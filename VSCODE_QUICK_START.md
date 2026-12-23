# VS Code Quick Start Guide

Get debugging working in 2 minutes.

## Setup (First Time Only)

1. **Open workspace:**
   ```bash
   code /workspaces/StellarFox
   ```

2. **Install extensions** (notification will appear)
   - Click "Install" on the recommendations popup
   - Or go to Extensions (`Ctrl+Shift+X`) > "Show Recommended"

3. **Install dependencies** (runs automatically)
   - Tasks auto-run on first open
   - Or manually: `npm install` in root and each folder

## Debug Backend

1. Press `Ctrl+Shift+D` to open debugger
2. Click the dropdown, select **Backend (Node.js)**
3. Press `F5` or click green play button
4. Set breakpoint: Click line number in code
5. Code pauses at breakpoint

## Debug Frontend

1. Press `Ctrl+Shift+D`
2. Select **Frontend (Next.js Dev)**
3. Press `F5`
4. Browser opens at `localhost:3000`
5. Set breakpoints in React components

## Debug Both Together

1. Press `Ctrl+Shift+D`
2. Select **Full Stack (Backend + Frontend)**
3. Press `F5`
4. Both debuggers start
5. Breakpoints work independently in each

## Debug Tests

**Backend tests:**
1. Press `Ctrl+Shift+D`
2. Select **Backend Tests**
3. Press `F5`

**Frontend tests:**
1. Press `Ctrl+Shift+D`
2. Select **Frontend Tests**
3. Press `F5`

**Single test file:**
1. Open test file
2. Select **Debug Single Jest Test**
3. Press `F5` - runs only that file with debugger

## Common Actions

| Action | Keyboard |
|--------|----------|
| Start debugging | `F5` |
| Pause | `F6` |
| Step over | `F10` |
| Step into | `F11` |
| Step out | `Shift+F11` |
| Continue | `F5` or `Ctrl+Shift+F5` |
| Toggle breakpoint | `F9` |
| Debug Console | `Ctrl+Shift+Y` |

## Debugging Tips

**Conditional Breakpoint:**
1. Right-click line number
2. "Add Conditional Breakpoint"
3. Enter condition (e.g., `userId === 123`)
4. Breaks only when true

**Inspect Values:**
- Hover over variable while paused
- Or type in Debug Console: `variableName`

**Watch Expression:**
1. Click "+" in Watch panel
2. Type variable name or expression
3. Updates as you debug

## Keyboard Shortcuts Cheat Sheet

- `Ctrl+K Ctrl+C` - Comment line
- `Ctrl+Shift+P` - Command Palette
- `Ctrl+Shift+X` - Extensions
- `Ctrl+Shift+T` - Open Terminal
- `Ctrl+D` - Add cursor to next match
- `Ctrl+Shift+L` - Select all occurrences

## Troubleshooting

**Port already in use?**
```bash
lsof -i :9229
kill -9 <PID>
```

**Dependencies not installed?**
```bash
npm install
npm --prefix backend install
npm --prefix frontend install
```

**TypeScript errors?**
```bash
npm --prefix backend run build
npm --prefix frontend run build
```

**Still stuck?** See [Full Debug Guide](./IDE_DEBUG_SETUP.md)

---

**Happy debugging!** 🐛
