# Debugging Quick Reference Card

## Start Debugging in 30 Seconds

### VS Code
```bash
code /workspaces/StellarFox
```
1. Install recommended extensions (popup)
2. Press `Ctrl+Shift+D`
3. Select debug config from dropdown
4. Press `F5`

### WebStorm/IntelliJ
```bash
webstorm /workspaces/StellarFox
```
1. Click run config dropdown (top right)
2. Select config from list
3. Click Debug icon or press `Shift+F9`

## Debug Configurations

| Config | Port | Frontend | Backend |
|--------|------|----------|---------|
| Backend (Node.js) | 9229 | - | ✅ |
| Frontend (Next.js) | 9230 | ✅ | - |
| Indexer | 9231 | - | ✅ |
| Backend Tests | 9232 | - | ✅ |
| Frontend Tests | 9233 | ✅ | - |
| Full Stack | 9229+9230 | ✅ | ✅ |

## Essential Keyboard Shortcuts

| Action | VS Code | WebStorm |
|--------|---------|----------|
| Start debug | `F5` | `Shift+F9` |
| Stop debug | `Ctrl+Shift+F5` | Click stop |
| Step over | `F10` | `F8` |
| Step into | `F11` | `F7` |
| Step out | `Shift+F11` | `Shift+F8` |
| Pause | `Ctrl+Shift+D` | `Ctrl+Alt+Break` |
| Toggle breakpoint | `F9` | `Ctrl+F8` |
| Conditional BP | Right-click | `Ctrl+Shift+F8` |
| Debug console | `Ctrl+Shift+Y` | `Alt+9` |
| Continue | `F5` | `F9` |

## Breakpoint Types

### Standard
Click line number

### Conditional
Right-click line > "Add Conditional Breakpoint"
```javascript
amount > 100
userId === targetUser
status === 'pending'
```

### Logpoint (VS Code only)
Right-click > "Add Logpoint"
```javascript
'User: ' + userId + ', Amount: ' + amount
```

## Debug Console Commands

```javascript
// Inspect variable
variableName

// Check type
typeof variable

// Explore object
user.profile.settings

// Get all keys
Object.keys(user)

// Filter array
transactions.filter(t => t.amount > 1000)

// Find item
users.find(u => u.id === 123)

// Execute function
calculateTotal([100, 200, 300])

// Modify (temporary)
user.email = 'test@example.com'
```

## Common Debugging Scenarios

### "Why is this variable undefined?"
1. Set breakpoint before variable access
2. Hover over variable in code
3. Or type in console: `variableName`

### "What's being sent in the API request?"
1. Breakpoint in route handler
2. In console: `req.body` or `req.query`

### "Why is this loop slow?"
1. Conditional breakpoint: `hits % 100 == 0`
2. Pauses every 100th iteration
3. Check memory usage

### "Why isn't React component updating?"
1. Install React DevTools browser extension
2. Open DevTools > Components tab
3. Watch for re-renders
4. Check props/state

### "Database query returns wrong data?"
1. Breakpoint before query
2. In console: `query.toSQL()`
3. See generated SQL and parameters

### "Memory leak in my app?"
1. Run > Profile (or similar)
2. Record memory for 30 seconds
3. IDE shows memory growth
4. Analyze what's holding references

## Watch Panel

Track variables as you debug.

**VS Code:**
1. Click "+" in Watch panel
2. Enter variable name
3. Updates as you step

**WebStorm:**
1. Right-click variable
2. "Add to Watches"
3. Appears in Watch panel

## Call Stack

See function call chain when paused.

**To debug:**
1. Click any frame in call stack
2. Jump to that function
3. See local variables at that point
4. Understand code flow

## Troubleshooting Quick Fixes

| Problem | Fix |
|---------|-----|
| Port in use | `lsof -i :9229` then `kill -9 <PID>` |
| Breakpoints not hit | Rebuild: `npm run build` |
| Debugger won't start | Check dependencies: `npm install` |
| Old code running | Restart debugger with `Ctrl+Shift+F5` |
| TypeScript errors | Rebuild: `npm run build` |
| Node not found | Install Node.js or check PATH |

## Tips

✅ **Use conditional breakpoints** instead of logging  
✅ **Check assumptions** about data  
✅ **Step through code** to understand flow  
✅ **Use console** while paused to test  
✅ **Watch expressions** to track changes  
✅ **Call stack** shows how you got here  
✅ **Modify variables** (temporarily) to test UI  

❌ Don't use `console.log` debugging  
❌ Don't guess at values  
❌ Don't skip frames in call stack  

## Debug Frontend with Browser DevTools

Open in debugger:
1. Frontend config running
2. Browser opens at localhost:3000
3. Press `F12` for DevTools
4. Tabs:
   - **Console** - Execute JavaScript
   - **Network** - See API calls
   - **Elements** - Inspect HTML
   - **Sources** - Set breakpoints in browser

## Full Documentation

- [VS Code Quick Start](./VSCODE_QUICK_START.md) (2 min read)
- [WebStorm Quick Start](./WEBSTORM_QUICK_START.md) (2 min read)
- [Full Debug Guide](./IDE_DEBUG_SETUP.md) (20+ pages)
- [Advanced Techniques](./DEBUGGING_TIPS.md) (40+ techniques)

## Setup Status

✅ VS Code configuration complete (`.vscode/`)  
✅ WebStorm configuration complete (`.idea/`)  
✅ Debug configurations for all services  
✅ Zero friction setup (auto-install, auto-detect)  
✅ Out-of-box debugging (breakpoints work immediately)  
✅ Comprehensive documentation  

## Next Steps

1. Choose your IDE: VS Code or WebStorm
2. Open project
3. Select debug configuration
4. Press F5 or Shift+F9
5. Start debugging! 🚀

---

**Happy debugging!** For issues, see troubleshooting section or full guides.
