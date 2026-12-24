import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from "node:crypto";

const prefix = "pingit1.";
const derive = (secret) =>
  Buffer.from(hkdfSync("sha256", secret, "", "pingit:memory-card:1", 32));

// Encrypts and authenticates text, so any edit makes it unreadable. The key
// stays in the database unless CARD_KEY shares one between Pingits.
export function createSeal(db, shared = "") {
  if (shared && shared.length < 20)
    throw Error("Set CARD_KEY to at least 20 characters, or leave it empty");
  db.prepare("INSERT OR IGNORE INTO server_keys VALUES('memory-card',?)").run(
    randomBytes(32),
  );
  const own = db
    .prepare("SELECT value FROM server_keys WHERE name='memory-card'")
    .get().value;
  // Cards sealed before CARD_KEY was set still open.
  const keys = [...(shared ? [shared] : []), own].map(derive);
  return {
    // The purpose stops one kind of sealed text from passing as another.
    seal(purpose, text) {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", keys[0], iv);
      cipher.setAAD(Buffer.from(purpose));
      const body = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
      return (
        prefix +
        Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url")
      );
    },
    // Returns null for anything this server did not seal.
    open(purpose, sealed) {
      if (typeof sealed !== "string" || !sealed.startsWith(prefix)) return null;
      const data = Buffer.from(sealed.slice(prefix.length), "base64url");
      if (data.length < 28) return null;
      for (const key of keys) {
        const decipher = createDecipheriv(
          "aes-256-gcm",
          key,
          data.subarray(0, 12),
          { authTagLength: 16 },
        );
        decipher.setAAD(Buffer.from(purpose));
        decipher.setAuthTag(data.subarray(12, 28));
        try {
          return Buffer.concat([
            decipher.update(data.subarray(28)),
            decipher.final(),
          ]).toString("utf8");
        } catch {}
      }
      return null;
    },
  };
}
