# Build Process Explained

## TypeScript vs JavaScript

### Development (TypeScript)
```
FireWall/src/
├── domain/
│   ├── entities/
│   │   └── FirewallRule.ts     ← Write TypeScript here
│   └── value-objects/
│       └── IPv4Address.ts      ← Type-safe code
└── adapters/
    └── in/http/
        └── server.ts           ← TypeScript compiler checks types
```

### Production (JavaScript)
```
dist/
├── domain/
│   ├── entities/
│   │   └── FirewallRule.js     ← Compiled JavaScript
│   └── value-objects/
│       └── IPv4Address.js      ← No types, pure JS
└── adapters/
    └── in/http/
        └── server.js           ← Node.js runs this
```

## Why This Design?

### TypeScript Benefits (Development)
✅ **Type Safety**: Catch errors before running
✅ **IDE Support**: Better autocomplete & refactoring
✅ **Documentation**: Types serve as inline docs
✅ **Maintainability**: Easier to understand code

```typescript
// TypeScript - compiler catches error
function add(a: number, b: number): number {
  return a + b;
}
add("hello", "world"); // ❌ Error: string is not assignable to number
```

### JavaScript Benefits (Production)
✅ **Performance**: No type-checking overhead at runtime
✅ **Compatibility**: Runs on any Node.js version
✅ **Smaller**: No TypeScript compiler needed in production
✅ **Standard**: JavaScript is what Node.js understands

## Build Commands

### Development Mode
```bash
npm run dev
```
- Uses `ts-node` to run TypeScript directly
- Hot reload with `nodemon`
- Type-checking in real-time
- Slower (compiles on-the-fly) but convenient

### Production Build
```bash
npm run build    # Compiles TS → JS into dist/
npm start        # Runs compiled JavaScript
```
- Compiles once upfront
- Faster runtime (no compilation)
- Optimized for production
- What you deploy to servers

## The Compilation Process

```
┌─────────────────┐
│ Write TypeScript │  FireWall/src/**/*.ts
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│   tsc Compiler   │  Reads tsconfig.json
└────────┬────────┘  - Checks types
         │           - Transpiles to JS
         │           - Generates .d.ts (type definitions)
         ▼
┌─────────────────┐
│  JavaScript      │  dist/**/*.js
│  (+ source maps) │  dist/**/*.d.ts
└─────────────────┘  dist/**/*.js.map
```

## What Gets Committed?

### ✅ Commit to Git
- `FireWall/src/**/*.ts` - Source code
- `package.json` - Dependencies
- `tsconfig.json` - TypeScript config
- `README.md` - Documentation
- `docs/` - Guides (testing, API examples, build process)
- `__tests__/**/*.ts` - Tests

### ❌ Don't Commit
- `dist/` - Generated code (in `.gitignore`)
- `node_modules/` - Dependencies (install with npm)
- `coverage/` - Test coverage reports
- `*.log` - Log files

## Why dist/ is Gitignored

1. **Generated Code**: Can be rebuilt anytime with `npm run build`
2. **Cleaner Diffs**: Source changes show up clearly in PRs
3. **Smaller Repo**: No duplicate code (TS + JS)
4. **CI/CD**: Build server generates it during deployment

## Deployment Flow

```
1. Developer writes TypeScript
   ↓
2. Git commit & push (only .ts files)
   ↓
3. CI/CD pipeline runs
   ↓
4. npm install (gets dependencies)
   ↓
5. npm run build (generates dist/)
   ↓
6. npm start (runs compiled JS)
   ↓
7. Production server running!
```

## Docker Multi-Stage Build

The `Dockerfile` mirrors this exact dev/production split using two stages:

```
┌─────────────────────────────┐   ┌──────────────────────────────┐
│  Stage: builder              │   │  Stage: production            │
│  - npm ci (full deps)        │   │  - npm ci --omit=dev          │
│  - COPY src/ + tsconfig.json │   │    (prod deps only, no tsc)   │
│  - npm run build → dist/     │──▶│  - COPY --from=builder dist/  │
│                               │   │  - CMD node dist/main/index.js│
└─────────────────────────────┘   └──────────────────────────────┘
        (discarded after build)         (this is what ships)
```

The final image never contains `typescript`, `ts-node`, `eslint`, `jest`, or
any other `devDependency` - only the compiled `dist/` output plus the
production dependencies needed to run it. `docker-compose.dev.yml` targets
`builder` (full toolchain, hot reload); `docker-compose.prod.yml` targets
`production`. See the [README's Getting Started
section](../README.md#getting-started) for build/run commands.

## TypeScript Config (`tsconfig.json`)

```json
{
  "compilerOptions": {
    "target": "ES2022",           // Output JavaScript version
    "module": "commonjs",         // Module system (Node.js)
    "rootDir": "./FireWall",      // Input: TypeScript source
    "outDir": "./dist",           // Output: Compiled JavaScript
    "strict": true,               // Strict type checking
    "sourceMap": true,            // For debugging
    "declaration": true           // Generate .d.ts files
  }
}
```

## Common Questions

### Q: Why not run TypeScript directly in production?
**A:** Runtime overhead. Node.js doesn't understand TypeScript natively, so you'd need `ts-node` which compiles on-the-fly (slower). Pre-compiling is faster.

### Q: Can I deploy without building?
**A:** No. Node.js only runs JavaScript. You must compile TypeScript first.

### Q: What if I forget to build?
**A:** `npm start` will fail because `dist/index.js` doesn't exist. Always run `npm run build` first for production.

### Q: Do I need TypeScript installed in production?
**A:** No! TypeScript is a `devDependency`. Production only needs Node.js to run the compiled `.js` files.

## Summary

| Environment | Files | Command | Speed | Use Case |
|-------------|-------|---------|-------|----------|
| **Development** | `.ts` | `npm run dev` | Slower | Coding with type safety |
| **Production** | `.js` | `npm start` | Faster | Running on servers |
| **Testing** | `.ts` | `npm test` | Medium | Jest compiles on-the-fly |

TypeScript = Better Developer Experience  
JavaScript = Better Runtime Performance

Both are needed! 🚀
