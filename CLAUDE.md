# Project Guide: NestJS + PostgreSQL + Prisma API

This file outlines the build instructions, code style, database management rules, and architectural guidelines for AI agents working in this repository.

## 🛠️ Common Commands

### Development & Build
*   **Install Dependencies:** `npm install`
*   **Run Dev Server:** `npm run start:dev`
*   **Build Production:** `npm run build`
*   **Lint & Format:** `npm run lint` / `npm run format`

### Database & Prisma (PostgreSQL)
*   **Generate Client:** `npx prisma generate`
*   **Create Migration:** `npx prisma migrate dev --name <migration_name>`
*   **Deploy Migrations:** `npx prisma migrate deploy`
*   **Open Prisma Studio:** `npx prisma studio`
*   **Seed Database:** `npx prisma db seed`

### Testing
*   **Unit Tests:** `npm run test`
*   **E2E Tests:** `npm run test:e2e`
*   **Test Coverage:** `npm run test:cov`

---

## 🏗️ Architecture & Directory Layout

We strictly follow a modular structure where every feature encapsulates its controllers, services, and modules.

```text
src/
├── app.module.ts            # Root module importing all feature modules
├── main.ts                  # Application bootstrap file
├── prisma/
│   ├── prisma.module.ts     # Global module exporting PrismaService
│   └── prisma.service.ts    # Service extending PrismaClient (with lifecycle hooks)
└── modules/                 # Feature-based folder structure
    └── users/               # Example: Users Feature
        ├── users.module.ts  # Modules register controllers & providers
        ├── users.controller.ts # Route handlers ONLY (Thin layer)
        ├── users.service.ts # Core business logic & Prisma operations
        └── dto/             # Validation DTOs (using class-validator)
```

---

## 📜 Code Style & TypeScript Rules

*   **Dependency Injection:** Never instantiate services with `new`. Use NestJS constructor injection.
*   **Controller Boundaries:** Keep controllers thin. They should handle HTTP routing, request parsing, and delegate immediately to services.
*   **Strict Typing:** Use strict mode TypeScript. Avoid `any` at all costs. Always specify return types for functions and async promises.
*   **Data Validation:** Use `class-validator` and `class-transformer` in DTOs. Never trust request bodies directly.
*   **Exports:** Use named exports exclusively. Avoid default exports.
*   **Imports:** Use path aliases (e.g., `src/modules/...`) instead of deeply nested relative imports (e.g., `../../../../`).

---

## 🗄️ PostgreSQL & Prisma Guidelines

*   **Database Constraints:** Use explicit PostgreSQL native features via Prisma (e.g., `@unique`, indexes using `@@index`, foreign key constraints).
*   **Naming Conventions:** Models must be PascalCase. Map them to snake_case database tables using `@@map("table_name")`. Field names should be camelCase but map to snake_case using `@map("field_name")`.
*   **Client Location:** Use the standard global `PrismaService` injected into your feature services. **Never** instantiate a raw `new PrismaClient()` within business logic.
*   **Query Strings:** Banned. Always utilize the type-safe Prisma query builder.
*   **Schema Consistency:** Every time `schema.prisma` is modified, immediately run `npx prisma migrate dev` followed by `npx prisma generate` to keep types synchronized.

---

## ❌ Anti-Patterns to Avoid

*   **No Raw Exceptions:** Do not manually catch database exceptions to print `console.log(e)`. Let global filters handle it or map them explicitly to `NotFoundException` or `BadRequestException`.
*   **No Hidden Env Access:** Do not use `process.env` directly inside services. Inject `ConfigService` from `@nestjs/config` for environment variables.
*   **No Direct DB Access in Controllers:** Controllers must not query Prisma directly. They must communicate strictly through services.

---

## 🧪 Testing Policy

*   **Unit Tests:** Every service function must have matching test specs in the same directory (`*.spec.ts`).
*   **Mocking Prisma:** Use `jest-mock-extended` or deep-mocking utilities to mock the `PrismaService` during unit tests so that no live database hits occur.
*   **E2E Tests:** Execute E2E controller tests using `supertest` against a dedicated test PostgreSQL environment.
