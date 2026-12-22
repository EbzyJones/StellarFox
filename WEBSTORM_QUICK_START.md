# WebStorm/IntelliJ IDEA Quick Start Guide

Get debugging working in 2 minutes.

## Setup (First Time Only)

1. **Open project:**
   - File > Open > `/workspaces/StellarFox`
   - Or `webstorm /workspaces/StellarFox`

2. **Configure Node Interpreter:**
   - Settings > Languages & Frameworks > Node.js
   - Should auto-detect, or select `/usr/bin/node`
   - Click OK

3. **Install dependencies** (runs automatically or manually):
   ```bash
   npm install
   npm --prefix backend install
   npm --prefix frontend install
   ```

## Debug Backend

1. Click run configuration dropdown (top right)
2. Select **Backend**
3. Click **Debug** icon (green bug) or press `Shift+F9`
4. Set breakpoint: Click line number in code
5. Code pauses at breakpoint

## Debug Frontend

1. Click run configuration dropdown
2. Select **Frontend**
3. Press `Shift+F9`
4. Browser opens at `localhost:3000`
5. Set breakpoints in React components

## Debug Tests

**Backend tests:**
1. Click configuration dropdown
2. Select **Backend Tests**
3. Press `Shift+F9`

**Frontend tests:**
1. Click configuration dropdown
2. Select **Frontend Tests**
3. Press `Shift+F9`

**Single test:**
1. Open test file
2. Right-click test name or function
3. Select **Debug** or press `Ctrl+Shift+F10`

## Debug Indexer

1. Click configuration dropdown
2. Select **Indexer**
3. Press `Shift+F9`

## Common Actions

| Action | Keyboard |
|--------|----------|
| Debug | `Shift+F9` |
| Run | `Shift+F10` |
| Pause | `Ctrl+Alt+Break` |
| Step over | `F8` |
| Step into | `F7` |
| Step out | `Shift+F8` |
| Continue | `F9` |
| Toggle breakpoint | `Ctrl+F8` |
| Debug window | `Alt+9` |

## Debugging Tips

**Conditional Breakpoint:**
1. Right-click line number
2. Click edit icon on breakpoint
3. Enter condition (e.g., `userId === 123`)
4. Click OK

**Inspect During Debug:**
- Hover over variable
- Or click variable > Inspect

**Evaluate Expression:**
1. Debug Console (Alt+9)
2. Type expression
3. Press Enter

**Add to Watch:**
1. Right-click variable
2. Select "Add to Watches"
3. Watch panel shows value

## Run Configurations

Auto-detected configurations:
- **Backend** - Backend Node.js server
- **Frontend** - Next.js dev server
- **Indexer** - Indexer service
- **Backend Tests** - Run backend Jest tests
- **Frontend Tests** - Run frontend Jest tests

Access from: Run > Run Configuration or top-right dropdown

## Code Inspection

**Real-time lint/error checking:**
- Problems appear in editor with red/yellow squiggles
- View > Tool Windows > Problems (Alt+6)
- Fix suggestions: `Alt+Enter`

**ESLint:**
- Runs automatically
- Settings > Languages & Frameworks > JavaScript > Code Quality Tools
- Enable ESLint checkbox

**TypeScript:**
- Settings > Languages & Frameworks > TypeScript
- Enable TypeScript support

## Keyboard Shortcuts Cheat Sheet

- `Ctrl+N` - New file
- `Ctrl+O` - Open file
- `Ctrl+Shift+P` - Find action
- `Ctrl+Shift+X` - Find in files
- `Ctrl+Alt+L` - Reformat code
- `Ctrl+/` - Comment line
- `Ctrl+D` - Add cursor to next match
- `Ctrl+Shift+Up/Down` - Move line up/down

## Troubleshooting

**Configuration not showing?**
1. Settings > Run/Debug > Run Configurations
2. If still missing: Import from `.idea/runConfigurations/`

**Port already in use?**
```bash
lsof -i :9229  # Backend
kill -9 <PID>
```

**Can't find Node interpreter?**
1. Settings > Languages & Frameworks > Node.js
2. Click "..." to browse: `/usr/bin/node`

**TypeScript not recognized?**
1. Settings > Languages & Frameworks > TypeScript
2. Enable TypeScript support
3. Set Node interpreter first

**Tests don't run?**
1. Settings > Languages & Frameworks > JavaScript > Tests
2. Set Jest package: `backend/node_modules/jest`
3. For frontend: `frontend/node_modules/jest`

## Enable TypeScript Project Service

For better TypeScript support:

1. Settings > Languages & Frameworks > TypeScript
2. Check "Use TypeScript Service"
3. Click OK

This enables:
- Better code completion
- Faster type checking
- Improved navigation

## Profiling

**Profile backend:**
1. Run configuration > **Backend**
2. Run > **Profile**
3. IDE shows CPU/memory usage

**Profile tests:**
1. Select test configuration
2. Run > **Profile**
3. View performance data

## Terminal Integration

Open terminal at any time:
- `Ctrl+Alt+T` or View > Tool Windows > Terminal
- Pre-configured to cd into workspace

Run commands in terminal:
```bash
npm run dev        # Start dev server
npm run build      # Build project
npm test           # Run tests
npm run lint       # Lint code
```

---

**Happy debugging!** 🐛

For more details, see [Full Debug Guide](./IDE_DEBUG_SETUP.md)
