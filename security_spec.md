# BAPARI SHOES — Security Specification & Threat Model

## 1. Data Invariants
1. **Strict Admin-Only Financial Isolation**: `productCosts`, `salesProfitLedger`, `businessSettings/private`, and `authorizedUsers` writes are strictly restricted to verified `owner` accounts (`isOwner()`). Staff accounts receive `PERMISSION_DENIED` on every read/list/write to cost or profit collections.
2. **Non-Self-Escalating RBAC**: A user cannot assign themselves `'owner'` or `'staff'` in `userRoles/{uid}` unless their verified email is the bootstrapped owner email OR matches an active invite in `authorizedUsers/{email}` with the exact invited `role`.
3. **Immutable Financial & Stock Audit Records**: Invoices (`invoices/{invoiceId}`) and stock movements (`stockMovements/{movementId}`) cannot be deleted (`allow delete: if false`). Staff cannot modify invoice grand totals, discounts, or cancel invoices; Staff can only append new payment entries.
4. **Non-Negative Stock Protection**: Staff stock updates on `products/{productId}` are restricted solely to `stockQuantity` and `updatedAt`, requiring `0 <= incoming().stockQuantity <= existing().stockQuantity`.
5. **Verified Identity**: Every authenticated read/write requires `request.auth != null && request.auth.token.email_verified == true`.

## 2. "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Product/Invoice Read**: `get /products/prod1` with `auth: null`.
2. **Staff Reading Private Purchase Cost**: `get /productCosts/prod1` as verified `staff` user.
3. **Staff Listing Sales & Profit Ledger**: `list /salesProfitLedger` as verified `staff` user.
4. **Staff Self-Escalating Role**: `create /userRoles/{staffUid}` with `{ role: "owner", ... }` when `authorizedUsers/{staffEmail}` has `role: "staff"`.
5. **Uninvited Stranger Claiming Role**: `create /userRoles/{strangerUid}` by verified Google user not in `authorizedUsers`.
6. **Spoofed Unverified Email Admin Attempt**: `get /productCosts/prod1` with `email: "mdtasrifurrohmanak@gmail.com"` and `email_verified: false`.
7. **Staff Creating/Editing Product Catalog Details**: `update /products/prod1` changing `name` or `code` as `staff`, or `create /products/prod2` with disallowed `regularPrice`.
8. **Staff Inflating Stock**: `update /products/prod1` setting `stockQuantity: 999` (higher than existing) as `staff`.
9. **Staff Cancelling or Altering Invoice Grand Total**: `update /invoices/inv1` changing `grandTotal` or `status: "cancelled"` as `staff`.
10. **Invoice Deletion Attempt**: `delete /invoices/inv1` even by `owner`.
11. **Shadow/Ghost Field Injection**: `create /products/prod1` with extra ghost field `secretFlag: true`.
12. **Resource Poisoning / Invalid ID**: `create /products/../../bad$id` or oversized string exceeding schema `maxLength`.
