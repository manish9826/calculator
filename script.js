// ==========================================================================
// Calculator Core Logic, State, and Theme Management
// ==========================================================================

// Application State variables
let currentInput = '0';          // Text currently shown as active output
let expressionTrack = '';        // Full expression formula sent for math evaluation
let angleMode = 'DEG';            // Trigonometry mode: 'DEG' or 'RAD'
let isMuted = false;             // UI audio click feedback
let isSciActive = false;         // Show scientific keys layout
let isEvaluated = false;         // Clear display on next keypress if evaluation just completed
let history = [];                // Previous equations

// Initialize variables on load
document.addEventListener('DOMContentLoaded', () => {
    loadTheme();
    loadHistory();
    setupEventListeners();
    updateDisplay();
});

// ==========================================================================
// Theme Management
// ==========================================================================

const themeDropdown = document.getElementById('theme-dropdown');
const themeMenuBtn = document.getElementById('theme-menu-btn');

const loadTheme = () => {
    const savedTheme = localStorage.getItem('aura-calc-theme') || 'theme-neon-dark';
    document.body.className = savedTheme;
    
    // Update dropdown highlights
    document.querySelectorAll('.theme-option').forEach(opt => {
        if (opt.getAttribute('data-theme') === savedTheme) {
            opt.classList.add('active');
        } else {
            opt.classList.remove('active');
        }
    });
};

const toggleThemeDropdown = (e) => {
    e.stopPropagation();
    themeDropdown.classList.toggle('hidden');
};

// ==========================================================================
// Safe Mathematical Evaluator Helper
// ==========================================================================

const dToR = (angle) => (angleMode === 'DEG' ? (angle * Math.PI) / 180 : angle);
const rToD = (rad) => (angleMode === 'DEG' ? (rad * 180) / Math.PI : rad);

// Factorial helper
const factorial = (n) => {
    if (n < 0 || !Number.isInteger(n)) return NaN;
    if (n === 0 || n === 1) return 1;
    let result = 1;
    for (let i = 2; i <= n; i++) result *= i;
    return result;
};

// Math mapping environment exposed in safe Function scope
const MathHelpers = {
    sin: (x) => Math.sin(dToR(x)),
    cos: (x) => Math.cos(dToR(x)),
    tan: (x) => Math.tan(dToR(x)),
    asin: (x) => rToD(Math.asin(x)),
    acos: (x) => rToD(Math.acos(x)),
    atan: (x) => rToD(Math.atan(x)),
    log: (x) => Math.log10(x),
    ln: (x) => Math.log(x),
    sqrt: (x) => Math.sqrt(x),
    pi: Math.PI,
    e: Math.E,
    fact: (x) => factorial(x)
};

const evaluateExpression = (expr) => {
    if (!expr || expr.trim() === '') return 0;

    // Convert display operators into evaluate-ready operators
    let jsExpr = expr
        .replace(/&times;/g, '*')
        .replace(/&divide;/g, '/')
        .replace(/×/g, '*')
        .replace(/÷/g, '/')
        .replace(/−/g, '-')
        .replace(/π/g, 'MathHelpers.pi')
        .replace(/e/g, 'MathHelpers.e')
        .replace(/\^/g, '**')
        .replace(/sin\(/g, 'MathHelpers.sin(')
        .replace(/cos\(/g, 'MathHelpers.cos(')
        .replace(/tan\(/g, 'MathHelpers.tan(')
        .replace(/asin\(/g, 'MathHelpers.asin(')
        .replace(/acos\(/g, 'MathHelpers.acos(')
        .replace(/atan\(/g, 'MathHelpers.atan(')
        .replace(/log\(/g, 'MathHelpers.log(')
        .replace(/ln\(/g, 'MathHelpers.ln(')
        .replace(/sqrt\(/g, 'MathHelpers.sqrt(')
        .replace(/fact\(/g, 'MathHelpers.fact(');

    // Balance open parenthesis automatically
    const openCount = (jsExpr.match(/\(/g) || []).length;
    const closeCount = (jsExpr.match(/\)/g) || []).length;
    if (openCount > closeCount) {
        jsExpr += ')'.repeat(openCount - closeCount);
    }

    // Safety check - remove accepted characters and helpers. If anything is left, block evaluation.
    const validationStr = jsExpr
        .replace(/MathHelpers\.(sin|cos|tan|asin|acos|atan|log|ln|sqrt|pi|e|fact)/g, '')
        .replace(/\*\*/g, '')
        .replace(/[0-9.+\-*/()\s,]/g, '');

    if (validationStr.trim() !== '') {
        throw new Error('Syntax Error');
    }

    // Evaluate in context of MathHelpers
    const result = new Function('MathHelpers', `return ${jsExpr}`)(MathHelpers);

    if (typeof result !== 'number' || isNaN(result)) {
        throw new Error('Error');
    }

    if (!isFinite(result)) {
        throw new Error('Infinity');
    }

    // Round long floats slightly to avoid standard JS float error (e.g. 0.1 + 0.2)
    return Math.round(result * 10000000000) / 10000000000;
};

// ==========================================================================
// Sound Effects Engine (Web Audio API Synthesizer)
// ==========================================================================

let audioCtx = null;

const playClickSound = () => {
    if (isMuted) return;
    try {
        if (!audioCtx) {
            audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        }
        if (audioCtx.state === 'suspended') {
            audioCtx.resume();
        }

        const osc = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();

        osc.connect(gainNode);
        gainNode.connect(audioCtx.destination);

        osc.type = 'sine';
        // Elegant high-tech chirp click
        osc.frequency.setValueAtTime(1000, audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(150, audioCtx.currentTime + 0.04);

        gainNode.gain.setValueAtTime(0.05, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.05);

        osc.start();
        osc.stop(audioCtx.currentTime + 0.05);
    } catch (e) {
        console.warn('Audio Context failed to play sound:', e);
    }
};

// ==========================================================================
// UI Updates & Keyboard Handlers
// ==========================================================================

const updateDisplay = () => {
    const formulaDisplay = document.getElementById('formula-display');
    const outputDisplay = document.getElementById('output-display');

    // Replace system operators with nice symbols for the screen UI
    let formattedExpr = expressionTrack
        .replace(/\*/g, ' &times; ')
        .replace(/\//g, ' &divide; ')
        .replace(/\*\*/g, '^')
        .replace(/fact\(/g, 'fact(')
        .replace(/-/g, ' &minus; ');
    
    formulaDisplay.innerHTML = formattedExpr;
    outputDisplay.textContent = currentInput;

    // Dynamically scale font size for large outputs to prevent overflow
    if (currentInput.length > 18) {
        outputDisplay.style.fontSize = '1.3rem';
    } else if (currentInput.length > 12) {
        outputDisplay.style.fontSize = '1.7rem';
    } else {
        outputDisplay.style.fontSize = '2.3rem';
    }
};

const handleInput = (val) => {
    playClickSound();

    if (isEvaluated && !['+', '-', '*', '/', '%', '^'].includes(val)) {
        // If calculation was just done, typing a new number clears previous trace
        expressionTrack = '';
        currentInput = '0';
    }
    isEvaluated = false;

    // 1. CLEAR & DELETE functions
    if (val === 'C') {
        currentInput = '0';
        expressionTrack = '';
        updateDisplay();
        return;
    }

    if (val === 'backspace') {
        if (expressionTrack.endsWith('(') && /[a-z]+$/.test(expressionTrack.slice(0, -1))) {
            // Remove full function word if deleting function parenthesis (e.g. "sin(")
            expressionTrack = expressionTrack.replace(/[a-z]+\($/, '');
        } else {
            expressionTrack = expressionTrack.slice(0, -1);
        }
        
        if (expressionTrack === '') {
            currentInput = '0';
        } else {
            // Extract the last number block to display as active output
            const lastPart = expressionTrack.split(/[\+\-\*\/%^()]/).pop();
            currentInput = lastPart === '' ? '0' : lastPart;
        }
        updateDisplay();
        return;
    }

    // 2. Trigonometry / Scientific functions
    if (['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'log', 'ln', 'sqrt', 'fact'].includes(val)) {
        expressionTrack += val + '(';
        currentInput = val + '(';
        updateDisplay();
        return;
    }

    // 3. Mathematical constant injection
    if (val === 'pi') {
        expressionTrack += 'π';
        currentInput = 'π';
        updateDisplay();
        return;
    }
    if (val === 'e') {
        expressionTrack += 'e';
        currentInput = 'e';
        updateDisplay();
        return;
    }

    // 4. Equal evaluation key
    if (val === '=') {
        try {
            const result = evaluateExpression(expressionTrack);
            
            // Save to history list
            saveToHistory(expressionTrack, result);

            // Display results
            currentInput = result.toString();
            expressionTrack = expressionTrack + ' =';
            isEvaluated = true;
        } catch (err) {
            currentInput = err.message || 'Error';
            isEvaluated = true;
        }
        updateDisplay();
        return;
    }

    // 5. Appending normal numbers and arithmetic operators
    // Check for duplicate decimals
    if (val === '.') {
        const parts = expressionTrack.split(/[\+\-\*\/%^()]/);
        const currentNumSegment = parts[parts.length - 1];
        if (currentNumSegment.includes('.')) return; // block double decimal
    }

    // Clear placeholder zero on fresh number entry
    if (currentInput === '0' && val !== '.' && !['+', '-', '*', '/', '%', '^'].includes(val)) {
        expressionTrack = val;
        currentInput = val;
    } else {
        expressionTrack += val;
        
        // Update current output panel view
        if (['+', '-', '*', '/', '%', '^'].includes(val)) {
            currentInput = val;
        } else {
            // Append standard numeric digit or decimal to last segment
            if (['+', '-', '*', '/', '%', '^'].includes(currentInput)) {
                currentInput = val;
            } else {
                currentInput += val;
            }
        }
    }
    updateDisplay();
};

// ==========================================================================
// Keyboard Event Binding
// ==========================================================================

const bindKeyboard = () => {
    document.addEventListener('keydown', (e) => {
        let key = e.key;

        // Skip typing events when inputs are active (none here, but good practice)
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

        // Visual click feedback on keys
        let buttonSelector = `button[data-val="${key}"]`;
        if (key === 'Enter') buttonSelector = `button[data-val="="]`;
        if (key === 'Escape') buttonSelector = `button[data-val="C"]`;
        if (key === 'Backspace') buttonSelector = `button[data-val="backspace"]`;
        if (key === '*') buttonSelector = `button[data-val="*"]`;
        if (key === '/') buttonSelector = `button[data-val="/"]`;

        const btnElement = document.querySelector(buttonSelector);
        if (btnElement) {
            btnElement.classList.add('active');
            setTimeout(() => btnElement.classList.remove('active'), 120);
        }

        // Logic mappings
        if (key >= '0' && key <= '9') handleInput(key);
        else if (key === '.') handleInput('.');
        else if (key === '+') handleInput('+');
        else if (key === '-') handleInput('-');
        else if (key === '*') handleInput('*');
        else if (key === '/') handleInput('/');
        else if (key === '%') handleInput('%');
        else if (key === '^') handleInput('^');
        else if (key === '(') handleInput('(');
        else if (key === ')') handleInput(')');
        else if (key === 'Enter' || key === '=') handleInput('=');
        else if (key === 'Backspace') handleInput('backspace');
        else if (key === 'Escape') handleInput('C');
    });
};

// ==========================================================================
// History List Drawer Logic
// ==========================================================================

const loadHistory = () => {
    const saved = localStorage.getItem('aura-calc-history');
    if (saved) {
        history = JSON.parse(saved);
        renderHistory();
    }
};

const saveToHistory = (expr, res) => {
    // Avoid double entries
    if (history.length > 0 && history[0].expr === expr) return;

    history.unshift({ expr, res: res.toString() });
    if (history.length > 30) history.pop(); // keep history size reasonable

    localStorage.setItem('aura-calc-history', JSON.stringify(history));
    renderHistory();
};

const renderHistory = () => {
    const list = document.getElementById('history-list');
    if (history.length === 0) {
        list.innerHTML = '<div class="history-empty">No calculations yet</div>';
        return;
    }

    list.innerHTML = history.map((item, idx) => `
        <div class="history-item" data-index="${idx}">
            <span class="history-item-expr">${item.expr}</span>
            <span class="history-item-res">${item.res}</span>
        </div>
    `).join('');

    // Bind click events on items
    document.querySelectorAll('.history-item').forEach(el => {
        el.addEventListener('click', () => {
            playClickSound();
            const idx = el.getAttribute('data-index');
            const item = history[idx];
            expressionTrack = item.expr;
            currentInput = item.res;
            isEvaluated = false;
            updateDisplay();
            // Close drawer on selection
            document.getElementById('history-drawer').classList.remove('open');
        });
    });
};

const clearHistory = () => {
    playClickSound();
    history = [];
    localStorage.removeItem('aura-calc-history');
    renderHistory();
};

// ==========================================================================
// Event Listeners Integration
// ==========================================================================

const setupEventListeners = () => {
    // Buttons grid click events
    document.querySelectorAll('.btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const val = btn.getAttribute('data-val');
            handleInput(val);
        });
    });

    // Sound toggle button
    const soundToggle = document.getElementById('sound-toggle');
    const soundOnIcon = soundToggle.querySelector('.sound-on-icon');
    const soundOffIcon = soundToggle.querySelector('.sound-off-icon');

    soundToggle.addEventListener('click', () => {
        isMuted = !isMuted;
        playClickSound();
        if (isMuted) {
            soundOnIcon.classList.add('hidden');
            soundOffIcon.classList.remove('hidden');
        } else {
            soundOnIcon.classList.remove('hidden');
            soundOffIcon.classList.add('hidden');
        }
    });

    // Mode Toggle (Standard/Scientific Layout switcher)
    const modeToggle = document.getElementById('mode-toggle');
    const sciModeToggle = document.getElementById('sci-mode-toggle');
    const calcContainer = document.querySelector('.calculator-container');
    const sciGrid = document.getElementById('sci-grid');
    const calcModeIndicator = document.getElementById('calc-mode-indicator');

    const setScientific = (active) => {
        playClickSound();
        isSciActive = active;
        if (active) {
            modeToggle.classList.remove('active-pill');
            sciModeToggle.classList.add('active-pill');
            calcContainer.classList.add('sci-active');
            sciGrid.classList.remove('hidden');
            calcModeIndicator.textContent = 'SCIENTIFIC';
        } else {
            modeToggle.classList.add('active-pill');
            sciModeToggle.classList.remove('active-pill');
            calcContainer.classList.remove('sci-active');
            sciGrid.classList.add('hidden');
            calcModeIndicator.textContent = 'STANDARD';
        }
    };

    modeToggle.addEventListener('click', () => setScientific(false));
    sciModeToggle.addEventListener('click', () => setScientific(true));

    // Radian / Degree toggle button
    const angleToggleBtn = document.getElementById('angle-toggle');
    const angleIndicator = document.getElementById('angle-mode');

    const toggleAngle = () => {
        playClickSound();
        angleMode = angleMode === 'DEG' ? 'RAD' : 'DEG';
        angleToggleBtn.textContent = angleMode;
        angleIndicator.textContent = angleMode;
    };

    angleToggleBtn.addEventListener('click', toggleAngle);

    // History drawer toggle
    const historyToggle = document.getElementById('history-toggle');
    const historyDrawer = document.getElementById('history-drawer');

    historyToggle.addEventListener('click', (e) => {
        playClickSound();
        e.stopPropagation();
        historyDrawer.classList.toggle('open');
    });

    // Clear history button
    document.getElementById('clear-history-btn').addEventListener('click', clearHistory);

    // Close drawers on outside click
    document.addEventListener('click', (e) => {
        // Theme dropdown close logic
        if (!themeDropdown.classList.contains('hidden') && !themeDropdown.contains(e.target) && e.target !== themeMenuBtn) {
            themeDropdown.classList.add('hidden');
        }
        // History drawer close logic
        if (historyDrawer.classList.contains('open') && !historyDrawer.contains(e.target) && !historyToggle.contains(e.target)) {
            historyDrawer.classList.remove('open');
        }
    });

    // Theme selector menu button click
    themeMenuBtn.addEventListener('click', toggleThemeDropdown);

    // Theme switching options select
    document.querySelectorAll('.theme-option').forEach(option => {
        option.addEventListener('click', () => {
            playClickSound();
            const selectedTheme = option.getAttribute('data-theme');
            localStorage.setItem('aura-calc-theme', selectedTheme);
            loadTheme();
            themeDropdown.classList.add('hidden');
        });
    });

    // Setup physical keyboard hooks
    bindKeyboard();
};
