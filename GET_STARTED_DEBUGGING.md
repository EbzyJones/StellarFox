# Get Started with IDE Debugging - Choose Your Path

Welcome! IDE debugging is now fully configured. Choose your IDE and follow the quick start guide.

## ⚡ 30-Second Start

Pick your IDE and follow the instructions:

### 🔵 VS Code
```bash
code /workspaces/StellarFox
```
👉 Then follow [VS Code Quick Start](./VSCODE_QUICK_START.md)

### 🧠 WebStorm/IntelliJ
```bash
webstorm /workspaces/StellarFox
```
👉 Then follow [WebStorm Quick Start](./WEBSTORM_QUICK_START.md)

---

## What's Included

✅ **IDE Configurations**
- VS Code (`.vscode/`) - 5 config files
- WebStorm (`.idea/`) - 7 config files

✅ **Debug Configurations** (Works immediately)
- Backend (Express + TypeScript)
- Frontend (Next.js + React)
- Indexer (Node.js service)
- Backend Tests (Jest)
- Frontend Tests (Jest)
- Full Stack (Backend + Frontend together)

✅ **Documentation** (40+ pages)
- Quick start guides (2 min each)
- Comprehensive debugging guide (20+ pages)
- Advanced techniques (40+ techniques)
- Reference card
- Setup summary

## 📖 Documentation Map

**I want to start debugging NOW:**
→ [VSCODE_QUICK_START.md](./VSCODE_QUICK_START.md) or [WEBSTORM_QUICK_START.md](./WEBSTORM_QUICK_START.md) (2 minutes)

**I want all the details:**
→ [IDE_DEBUG_SETUP.md](./IDE_DEBUG_SETUP.md) (20+ pages, complete reference)

**I need to debug something specific:**
→ [DEBUGGING_TIPS.md](./DEBUGGING_TIPS.md) (40+ techniques, advanced)

**I want a quick reference:**
→ [QUICK_DEBUG_REFERENCE.md](./QUICK_DEBUG_REFERENCE.md) (1-page card)

**I want an overview:**
→ [IDE_SETUP_SUMMARY.md](./IDE_SETUP_SUMMARY.md) (complete summary)

---

## Common Scenarios

### "I want to debug the backend API"

1. **VS Code:**
   - Press `Ctrl+Shift+D`
   - Select "Backend (Node.js)"
   - Press `F5`

2. **WebStorm:**
   - Click run dropdown (top right)
   - Select "Backend"
   - Press `Shift+F9`

3. Set breakpoint: Click line number in code
4. Make API request to trigger breakpoint
5. Inspect variables while paused

👉 See [Backend Debugging Section](./IDE_DEBUG_SETUP.md#debugging-backends)

### "I want to debug the frontend React components"

1. **VS Code:**
   - Press `Ctrl+Shift+D`
   - Select "Frontend (Next.js Dev)"
   - Press `F5`

2. **WebStorm:**
   - Click run dropdown
   - Select "Frontend"
   - Press `Shift+F9`

3. Browser opens at localhost:3000
4. Set breakpoint in React component
5. Interact with UI to trigger breakpoint

👉 See [Frontend Debugging Section](./IDE_DEBUG_SETUP.md#debugging-backends)

### "I want to debug both backend and frontend at the same time"

1. **VS Code:**
   - Press `Ctrl+Shift+D`
   - Select "Full Stack (Backend + Frontend)"
   - Press `F5`

2. **WebStorm:**
   - Start Backend debugger
   - Start Frontend debugger in another window/tab

Both run simultaneously with independent breakpoints.

👉 See [Full Stack Debugging](./IDE_DEBUG_SETUP.md#full-stack-debugging)

### "I want to debug a test file"

1. **VS Code:**
   - Open test file (e.g., `backend/src/__tests__/example.test.ts`)
   - Press `Ctrl+Shift+D`
   - Select "Backend Tests" or "Frontend Tests"
   - Press `F5`

2. **WebStorm:**
   - Open test file
   - Right-click test name
   - Select "Debug"

Debugger pauses at breakpoints in test code.

👉 See [Debugging Tests](./IDE_DEBUG_SETUP.md#debugging-tests)

### "I found a bug in a loop - what's the best way to debug it?"

Use **conditional breakpoints** to avoid stopping at every iteration:

1. Right-click line number
2. "Add Conditional Breakpoint"
3. Enter condition: `hits % 100 == 0` (pauses every 100th iteration)

👉 See [Breakpoint Techniques](./DEBUGGING_TIPS.md#breakpoint-techniques)

### "I want to inspect the value of a variable"

**While debugger is paused:**

1. Hover over variable (tooltip shows value)
2. Or open Debug Console (`Ctrl+Shift+Y` in VS Code, `Alt+9` in WebStorm)
3. Type variable name
4. See value in console

👉 See [Console Tricks](./DEBUGGING_TIPS.md#console-tricks)

---

## Keyboard Shortcuts

### Most Important (Remember These)

| VS Code | WebStorm | Action |
|---------|----------|--------|
| `F5` | `Shift+F9` | Start debugging |
| `F9` | `Ctrl+F8` | Toggle breakpoint |
| `F10` | `F8` | Step over |
| `F11` | `F7` | Step into |
| `Shift+F11` | `Shift+F8` | Step out |

### Other Useful

| VS Code | WebStorm | Action |
|---------|----------|--------|
| `Ctrl+Shift+Y` | `Alt+9` | Open Debug Console |
| `Ctrl+Shift+D` | - | Open Debugger panel |
| `Ctrl+Shift+F5` | Click stop | Stop debugging |
| Right-click | `Ctrl+Shift+F8` | Conditional breakpoint |

👉 See [Full Keyboard Reference](./QUICK_DEBUG_REFERENCE.md#essential-keyboard-shortcuts)

---

## Troubleshooting

### "Port already in use"
```bash
lsof -i :9229  # Check which process
kill -9 <PID>  # Kill the process
```

### "Breakpoints don't work"
```bash
npm run build  # Rebuild with source maps
```

### "Dependencies not installed"
```bash
npm install
npm --prefix backend install
npm --prefix frontend install
npm --prefix indexer install
```

### "More help needed"
→ See [Full Troubleshooting Guide](./IDE_DEBUG_SETUP.md#troubleshooting)

---

## What You'll Be Able to Do

✅ Debug backend Express server line-by-line  
✅ Debug frontend React components interactively  
✅ Debug both simultaneously  
✅ Set conditional breakpoints  
✅ Inspect and modify variables while paused  
✅ View call stack and understand code flow  
✅ Debug Jest test files  
✅ Profile memory and performance  
✅ Use advanced debugging techniques  

---

## Next Steps

### Step 1: Choose Your IDE
- **VS Code?** → Follow [VSCODE_QUICK_START.md](./VSCODE_QUICK_START.md)
- **WebStorm?** → Follow [WEBSTORM_QUICK_START.md](./WEBSTORM_QUICK_START.md)

### Step 2: Start Your First Debug Session
- 30 seconds to get started
- Select configuration from dropdown
- Press F5 or Shift+F9
- Set breakpoint, trigger it

### Step 3: Learn More (Optional)
- [Comprehensive Debugging Guide](./IDE_DEBUG_SETUP.md)
- [Advanced Debugging Techniques](./DEBUGGING_TIPS.md)

---

## Project Structure

```
/workspaces/StellarFox/
├── 📂 backend/              ← Express API
├── 📂 frontend/             ← Next.js React app
├── 📂 indexer/              ← Node.js indexer service
├── 📂 contracts/            ← Rust smart contracts
│
├── 📂 .vscode/              ← VS Code config (autom. detected)
│   ├── settings.json
│   ├── launch.json
│   ├── tasks.json
│   └── extensions.json
│
├── 📂 .idea/                ← WebStorm config (auto-detected)
│   ├── runConfigurations/
│   └── inspectionProfiles/
│
├── 📄 GET_STARTED_DEBUGGING.md        ← You are here 👈
├── 📄 VSCODE_QUICK_START.md           ← 2 min quick start
├── 📄 WEBSTORM_QUICK_START.md         ← 2 min quick start
├── 📄 IDE_DEBUG_SETUP.md              ← Comprehensive (20+ pages)
├── 📄 DEBUGGING_TIPS.md               ← Advanced techniques
├── 📄 QUICK_DEBUG_REFERENCE.md        ← 1-page reference
└── 📄 IDE_SETUP_SUMMARY.md            ← Overview
```

---

## Features

🚀 **Zero Setup Friction**
- Auto-detects configurations
- Dependencies auto-install (VS Code)
- One-click debugging

📍 **Breakpoints Work Out of Box**
- Set breakpoint, it works immediately
- Source maps enabled
- Step through TypeScript code

🔧 **Professional Features**
- Conditional breakpoints
- Watch expressions
- Call stack inspection
- Variable modification
- Performance profiling

📚 **Complete Documentation**
- Quick start (2 minutes)
- Comprehensive guide (20+ pages)
- Advanced techniques (40+ techniques)
- Keyboard shortcuts
- Troubleshooting

---

## Get Started Now! 🚀

### VS Code Users
```bash
code /workspaces/StellarFox
# Then read VSCODE_QUICK_START.md (2 minutes)
```

### WebStorm/IntelliJ Users
```bash
webstorm /workspaces/StellarFox
# Then read WEBSTORM_QUICK_START.md (2 minutes)
```

That's it! You're ready to debug. 🎉

---

**Questions?** Check the relevant guide:
- [Quick Start Guides](./VSCODE_QUICK_START.md) (2 min)
- [Comprehensive Guide](./IDE_DEBUG_SETUP.md) (20+ pages)
- [Reference Card](./QUICK_DEBUG_REFERENCE.md) (quick lookup)

**Happy debugging!** 🐛
