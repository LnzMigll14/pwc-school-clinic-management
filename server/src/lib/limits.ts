/** Maximum lengths for free text. Real entries never come close; these stop pasted documents. Mirrored in client/src/lib/limits.ts. */
export const LIMITS = { name: 80, studentNumber: 20, program: 120, relationship: 60, phone: 40, email: 254, tag: 100, tags: 30, note: 2000, voidReason: 500, strength: 40, unit: 40, batchNo: 40, reason: 500, quantity: 100000 } as const;
