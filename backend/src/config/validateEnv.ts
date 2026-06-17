export function validateEnv(): void {
  const errors: string[] = [];

  // Required — server cannot function without these
  const required = [
    "JWT_SECRET",
    "SIGNING_LINK_SECRET",
    "DATABASE_URL",
    "STORAGE_ENCRYPTION_KEY",
    "PRIVATE_KEY_ENCRYPTION_KEY",
  ];

  for (const key of required) {
    if (!process.env[key]) {
      errors.push(`  ✗ ${key} is missing`);
    }
  }

  // JWT_SECRET must be at least 32 characters
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length < 32) {
    errors.push(`  ✗ JWT_SECRET must be at least 32 characters`);
  }

  // SIGNING_LINK_SECRET must be at least 32 characters
  if (
    process.env.SIGNING_LINK_SECRET &&
    process.env.SIGNING_LINK_SECRET.length < 32
  ) {
    errors.push(`  ✗ SIGNING_LINK_SECRET must be at least 32 characters`);
  }

  // Encryption keys must be exactly 64 hex characters (32 bytes for AES-256)
  const hexKeyPattern = /^[0-9a-fA-F]{64}$/;

  if (
    process.env.STORAGE_ENCRYPTION_KEY &&
    !hexKeyPattern.test(process.env.STORAGE_ENCRYPTION_KEY)
  ) {
    errors.push(`  ✗ STORAGE_ENCRYPTION_KEY must be exactly 64 hex characters`);
  }

  if (
    process.env.PRIVATE_KEY_ENCRYPTION_KEY &&
    !hexKeyPattern.test(process.env.PRIVATE_KEY_ENCRYPTION_KEY)
  ) {
    errors.push(
      `  ✗ PRIVATE_KEY_ENCRYPTION_KEY must be exactly 64 hex characters`,
    );
  }

  if (errors.length > 0) {
    console.error("\n[App] ❌ Environment validation failed:\n");
    errors.forEach((e) => console.error(e));
    console.error("\nFix the above issues in your .env file and restart.\n");
    process.exit(1);
  }

  console.log("[App] ✅ Environment variables validated");
}
