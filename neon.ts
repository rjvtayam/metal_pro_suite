import { defineConfig } from "@neon/config/v1";

export default defineConfig({
  // Declare your Neon services here
  auth: false,
  buckets: {
    // public_read: anonymous reads are allowed at the branch endpoint, but the
    // app never links there — media flows through the HMAC-gated /media/{key}
    // route (STORAGE_PUBLIC_BASE_URL stays empty, so public_url() returns the
    // relative path). Keys are server-generated UUIDs (storage.build_key).
    uploads: { access: "public_read" },
  },
  // Branch policy: per-branch tuning
  branch: (branch) => {
    if (branch.isDefault) {
      // Default branch: no overrides, uses project defaults
      return {};
    }
    if (!branch.exists) {
      // New non-default branches: auto-expire
      // Run `neon checkout <name>` to create a new branch with these settings
      return { ttl: "7d" };
    }
    // Existing branch: no changes
    return {};
  },
});
