# IDE Integration and Debugging Guide

This guide covers zero-setup-friction debugging for StellarFox in VS Code and WebStorm/IntelliJ. Debugging is working out of the box after initial setup.

## Table of Contents

1. [Quick Start](#quick-start)
2. [VS Code Setup](#vs-code-setup)
3. [WebStorm/IntelliJ Setup](#webstormintellij-setup)
4. [Debugging Backends](#debugging-backends)
5. [Debugging Tests](#debugging-tests)
6. [Debugging Frontend](#debugging-frontend)
7. [Breakpoints and Console](#breakpoints-and-console)
8. [Troubleshooting](#troubleshooting)

---

## Quick Start

### For VS Code
1. Open the workspace folder in VS Code
2. Install recommended extensions (prompt will appear)
3. Go to **Run** > **Add Configuration** or press `Ctrl+Shift+D`
4. Select one of the debug configurations (Backend, Frontend, etc.)
5. Press `F5` to start debugging

### For WebStorm/IntelliJ
1. Open the project folder
2. IDEs will auto-detect run configurations
3. Click the debug icon next to the run configuration name
4. Or use keyboard shortcut: `Shift+F9`

---

## VS Code Setup

### Installation

The `.vscode` folder in this repository contains all configuration files:
- `settings.json` - Editor and workspace settings
- `launch.json` - Debug configurations
- `tasks.json` - Build and run tasks
- `extensions.json` - Recommended extensions

### Recommended Extensions

Install the extensions from the sidebar:
1. Go to **Extensions** (`Ctrl+Shift+X`)
2. Click "Show Recommended Extensions"
3. Install all recommendations

**Key Extensions:**
- **ESLint** - Real-time linting
- **Prettier** - Code formatting
- **Jest** - Test integration
- **GitLens** - Git integration
- **TypeScript** - Better TypeScript support
- **Docker** - Docker integration
- **Remote Containers** - Dev container support
- **Rust Analyzer** - Smart Contracts debugging

### Initial Setup

After opening the workspace:

```bash
# Install dependencies for all packages
npm install
npm --prefix backend install
npm --prefix frontend install
npm --prefix indexer install
```

The `.vscode/tasks.json` includes auto-install tasks on first open.

---

## WebStorm/IntelliJ Setup

### Installation

The `.idea` folder contains all configuration:
- `runConfigurations/` - Run/Debug configurations
- `inspectionProfiles/` - Code inspection settings
- `workspace.xml` - IDE workspace settings

### Auto-Detection

WebStorm/IntelliJ automatically:
- Detects run configurations in `.idea/runConfigurations/`
- Configures Node.js interpreter
- Sets up TypeScript support
- Enables ESLint and TSLint

### Manual Configuration

If configurations don't appear:

1. **File** > **Project Structure** > **Project**
   - Set Node Interpreter: auto-detected or `node` command
   - Set Package Manager: `npm`

2. **File** > **Settings** > **Languages & Frameworks** > **TypeScript**
   - Enable TypeScript support
   - Set TypeScript language service to on

3. **File** > **Settings** > **Languages & Frameworks** > **JavaScript** > **Code Quality Tools**
   - Enable ESLint
   - Enable Jest

### Run Configurations in IDE

Look for these in the Run menu:
- Backend
- Frontend
- Indexer
- Backend Tests
- Frontend Tests

---

## Debugging Backends

### Backend Debug (Node.js)

**VS Code:**
1. Press `Ctrl+Shift+D` to open Run and Debug
2. Select "Backend (Node.js)"
3. Press `F5`

**WebStorm:**
1. Click Run configuration dropdown
2. Select "Backend"
3. Click Debug icon (green bug) or press `Shift+F9`

**What happens:**
- Starts the backend with `ts-node-dev` in watch mode
- Debugger listens on port 9229
- Code changes trigger restart
- Breakpoints work immediately

**Example:**

In `/workspaces/StellarFox/backend/src/index.ts`:
```typescript
app.listen(3001, () => {
  console.log('Server running on port 3001'); // Set breakpoint here
});
```

Click the line number to set a breakpoint. When the server starts, execution pauses at this line.

### Frontend Next.js Debug

**VS Code:**
1. Select "Frontend (Next.js Dev)"
2. Press `F5`

**WebStorm:**
1. Select "Frontend" run configuration
2. Click Debug icon

**What happens:**
- Starts Next.js dev server on port 3000
- Debugger listens on port 9230
- Fast refresh enabled
- Source maps work for JSX/TypeScript

### Indexer Debug

**VS Code:**
1. Select "Indexer (Node.js)"
2. Press `F5`

**WebStorm:**
1. Select "Indexer"
2. Click Debug icon

---

## Full Stack Debugging

Debug backend and frontend simultaneously.

**VS Code:**
1. Select "Full Stack (Backend + Frontend)" compound
2. Press `F5`

This launches both debuggers in one session:
- Backend on port 9229
- Frontend on port 9230
- Both stop at breakpoints independently

**WebStorm:**
Not available as compound but you can:
1. Debug Backend
2. Debug Frontend (new window or tab)

---

## Debugging Tests

### Backend Tests

**VS Code:**
1. Select "Backend Tests"
2. Press `F5`
3. Tests run with debugger attached

**WebStorm:**
1. Select "Backend Tests"
2. Click Debug

The debugger pauses at breakpoints in test files:

```typescript
// backend/src/__tests__/example.test.ts
it('should do something', () => {
  const result = someFunction(); // Breakpoint here
  expect(result).toBe(true);
});
```

### Frontend Tests

**VS Code:**
1. Select "Frontend Tests"
2. Press `F5`

**WebStorm:**
1. Select "Frontend Tests"
2. Click Debug

### Debug Single Test File

**VS Code:**
1. Open the test file
2. Select "Debug Single Jest Test" (available when test file is active)
3. Press `F5`

**WebStorm:**
1. Open test file
2. Click the small debug icon next to the test name
3. Or right-click test > **Debug**

---

## Breakpoints and Console

### Setting Breakpoints

#### VS Code
- Click on the line number in the editor
- Press `F9` to toggle
- Conditional: Right-click line > "Add Conditional Breakpoint"

#### WebStorm
- Click on the line number
- Press `Ctrl+Shift+F8` for conditional breakpoint
- Or right-click > "Add Breakpoint"

### Debug Console

Both IDEs show the Debug Console when debugging:

**VS Code:**
- **View** > **Debug Console** or press `Ctrl+Shift+Y`

**WebStorm:**
- **View** > **Tool Windows** > **Debug**

### Evaluating Expressions

In the Debug Console, type any JavaScript expression:

```javascript
// When paused, type:
result
// Returns the value of `result` variable

Object.keys(user)
// Shows all keys in the `user` object

result ? 'yes' : 'no'
// Evaluate expressions
```

### Call Stack

When paused:
- **VS Code:** Shows in "Call Stack" panel on left
- **WebStorm:** Shows in "Frames" panel

Click any frame to jump to that code location.

### Variables Panel

View all variables in scope when debugger is paused:

**VS Code:** "Variables" panel
- Local: Variables in current scope
- Global: Global variables
- Statics: Class static members

**WebStorm:** "Variables" panel
- Same structure

### Watch Expressions

**VS Code:**
1. Click "+" in Watch panel
2. Type variable name or expression
3. Watch updates as you debug

**WebStorm:**
1. Right-click variable
2. Select "Add to Watches"

---

## Environment-Specific Debugging

### Development Environment

Default for all debug configurations:

```env
NODE_ENV=development
DEBUG=app:*
```

### Production-Like Debugging

Create a custom launch configuration to test production settings.

**VS Code** (add to `.vscode/launch.json`):
```json
{
  "name": "Backend (Production-like)",
  "type": "node",
  "request": "launch",
  "program": "${workspaceFolder}/backend/node_modules/ts-node-dev/lib/index.js",
  "args": ["--respawn", "src/index.ts"],
  "cwd": "${workspaceFolder}/backend",
  "env": {
    "NODE_ENV": "production",
    "DEBUG": ""
  }
}
```

### Docker Debugging

Debug containers locally (Advanced):

```bash
# Start containers in debug mode
docker-compose -f docker-compose.yml up -d

# Attach debugger to running container
# VS Code: Command Palette > Attach to Node Process
# WebStorm: Run > Attach to Process
```

---

## Source Maps

Source maps enable debugging TypeScript directly (not compiled JavaScript).

Configuration already set:
- **Backend:** `tsconfig.json` has `"sourceMap": true`
- **Frontend:** Next.js automatically generates source maps
- **Indexer:** `tsconfig.json` configured

Verify in debugger:
- Breakpoints set in `.ts` files work
- Stack traces show `.ts` file names
- Variables display TypeScript names

If source maps fail:
1. Check `outFiles` in launch configuration
2. Verify source map files exist in `dist/`
3. Rebuild: `npm run build`

---

## Multi-Workspace Debugging

For debugging across workspace folders:

**VS Code:**
1. **File** > **Add Folder to Workspace**
2. Add `/workspaces/StellarFox`
3. Each folder can have its own `.vscode` config

**WebStorm:**
1. **File** > **Attach Project** to add more directories
2. Or open the main folder containing all subdirectories

---

## Remote Debugging

### SSH into Development Machine

**VS Code:**
1. Install "Remote - SSH" extension
2. **F1** > "Remote-SSH: Connect to Host"
3. Enter SSH connection string
4. Run debug configurations normally

**WebStorm:**
1. **Tools** > **Deployment** > **Configuration**
2. Add SSH server details
3. Configure Remote Interpreter in Project Settings

### Debug in Docker Container

**VS Code:**
1. Install "Dev Containers" extension
2. `.devcontainer/devcontainer.json` defines environment
3. Click "Reopen in Container"
4. Debug configurations work inside container

**WebStorm:**
1. **Settings** > **Project** > **Python Interpreter**
2. Select Docker Compose interpreter
3. Run/Debug in container

---

## Keyboard Shortcuts

### VS Code
- `F5` - Start debugging / Continue
- `F6` - Pause
- `F9` - Toggle breakpoint
- `Ctrl+Shift+D` - Open Run and Debug
- `Ctrl+Shift+Y` - Debug Console
- `F10` - Step over
- `F11` - Step into
- `Shift+F11` - Step out

### WebStorm
- `Shift+F9` - Debug
- `Shift+F10` - Run
- `F8` - Toggle breakpoint
- `Ctrl+F8` - Conditional breakpoint
- `F9` - Resume program
- `Alt+F9` - Run to cursor
- `F10` - Step over
- `F11` - Step into
- `Shift+F11` - Step out

---

## Troubleshooting

### Debugger Won't Connect

**Problem:** "Cannot connect to debugger"

**Solution:**
1. Check if port is in use:
   ```bash
   lsof -i :9229  # Backend
   lsof -i :9230  # Frontend
   lsof -i :9231  # Indexer
   ```
2. Kill process using port:
   ```bash
   kill -9 <PID>
   ```
3. Try again

### Breakpoints Not Working

**Problem:** "Breakpoints are set but not hit"

**Solutions:**
1. Verify source maps are generated:
   ```bash
   cd backend && npm run build
   ```
2. Check `sourceMaps: true` in launch config
3. Ensure code is actually running (add `console.log`)
4. Restart debugger

### Slow Debugging

**Problem:** "Debugger is slow or freezes"

**Solutions:**
1. Disable unused features:
   - Hover over values manually instead of auto-inspect
   - Skip some breakpoints
2. Increase heap size in launch config:
   ```json
   "runtimeArgs": ["--max-old-space-size=4096"]
   ```
3. Use conditional breakpoints to debug less frequently hit code

### TypeScript Changes Not Applied

**Problem:** "Changed TypeScript file, but debugger uses old code"

**Solutions:**
1. Debugger should auto-restart with `ts-node-dev --respawn`
2. Manual restart: Stop and start debugging again
3. Clear compiled cache:
   ```bash
   rm -rf backend/dist
   npm run build
   ```

### Multiple Debuggers Conflict

**Problem:** "Only one debugger connects when running full stack"

**Solution:**
1. Each debugger uses different port:
   - Backend: 9229
   - Frontend: 9230
   - Indexer: 9231
2. Ports should not conflict
3. If still conflicting, change ports in `.vscode/launch.json`

### Cannot Find Module Errors

**Problem:** "Debugger says module not found"

**Solutions:**
1. Install dependencies:
   ```bash
   npm install
   npm --prefix backend install
   npm --prefix frontend install
   ```
2. Clear node_modules and reinstall:
   ```bash
   rm -rf node_modules package-lock.json
   npm install
   ```

### Process Won't Start in Debugger

**Problem:** "Process terminates immediately"

**Check:**
1. Run without debugger first:
   ```bash
   cd backend && npm run dev
   ```
2. Fix any startup errors
3. Retry in debugger

---

## Tips & Best Practices

### Efficient Debugging

1. **Use conditional breakpoints** instead of logging
2. **Watch expressions** to track variable changes
3. **Logpoints** (VS Code): Like breakpoints but log instead of pause
4. **Call stack** to understand code flow

### Testing While Debugging

1. Keep test runner in one terminal
2. Debug specific test files
3. Use debugger within tests to understand assertions

### Code Inspection

- Hover over variables to see their value
- Expand objects to explore structure
- Right-click > "Copy" to copy value to clipboard

### Performance Profiling

**VS Code:**
- Integrated profiler: Run > "Start with Performance Profiling"

**WebStorm:**
- Built-in profiler: Run > "Profile..."

---

## Next Steps

- [Backend Architecture Guide](./docs/BACKEND_ARCHITECTURE.md)
- [Frontend Development Guide](./docs/FRONTEND_GUIDE.md)
- [Testing Guide](./docs/TESTING.md)
- [Performance Optimization](./docs/PERFORMANCE.md)

---

For issues or improvements, see [Contributing Guide](./CONTRIBUTING.md).
