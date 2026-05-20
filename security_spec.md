# Security Specification - Casa Sales

## Data Invariants
- A product must have a unique `codigo_fornecedor`.
- All fields are required for a valid entry.
- `updatedAt` must be a server-side timestamp equivalent.

## The Dirty Dozen Payloads
1. **Identity Spoofing**: Attempt to create a product as an anonymous user (if restricted).
2. **Ghost Field Injection**: Adding `isAdmin: true` to a product document.
3. **Type Poisoning**: `codigo_fornecedor` as a boolean.
4. **Massive Payload**: 2MB string in `veiculos_compativeis`.
5. **ID Hijacking**: Updating a product that belongs to another "tenant" (if multi-tenant, although here it's global for the store).
6. **State Skip**: Bypassing a required field.
7. **Malformed ID**: Document ID with junk characters.
8. **PII Leak**: Accessing a private collection (if any).
9. **Email Spoof**: Accessing admin paths with unverified email.
10. **Query Scraping**: Listing all products without authorized filters (if applicable).
11. **Negative Size**: Empty strings for required names.
12. **Timestamp Fraud**: Providing a client-side timestamp in the future.

## Test Runner (Logic)
- All the above must return `PERMISSION_DENIED`.
