import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@workspace/db", () => {
  const rows: Array<{
    key: string;
    challenge: string;
    credentialType: "customer" | "officer" | null;
    expiresAt: Date;
  }> = [];

  const mockDb = {
    _rows: rows,
    insert: vi.fn().mockReturnValue({
      values: vi.fn().mockReturnValue({
        onConflictDoUpdate: vi.fn().mockImplementation(async () => {
          return;
        }),
      }),
    }),
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockImplementation(async () => {
          return [];
        }),
      }),
    }),
    delete: vi.fn().mockReturnValue({
      where: vi.fn().mockImplementation(async () => {
        return;
      }),
    }),
  };

  return {
    db: mockDb,
    passkeyChallengesTable: {
      key: "key",
      challenge: "challenge",
      credentialType: "credential_type",
      expiresAt: "expires_at",
    },
    passkeyCredentialsTable: {},
    sessionsTable: {},
  };
});

vi.mock("drizzle-orm", () => ({
  eq: vi.fn((col: unknown, val: unknown) => ({ col, val, op: "eq" })),
  lt: vi.fn((col: unknown, val: unknown) => ({ col, val, op: "lt" })),
}));

import {
  storeChallenge,
  consumeChallenge,
  pruneExpiredChallenges,
  CHALLENGE_TTL_MS,
} from "./challengeStore.js";
import { db } from "@workspace/db";

type MockDb = {
  _rows: Array<{
    key: string;
    challenge: string;
    credentialType: "customer" | "officer" | null;
    expiresAt: Date;
  }>;
  insert: ReturnType<typeof vi.fn>;
  select: ReturnType<typeof vi.fn>;
  delete: ReturnType<typeof vi.fn>;
};

function getMockDb(): MockDb {
  return db as unknown as MockDb;
}

function setupDbWithRow(row: {
  key: string;
  challenge: string;
  credentialType: "customer" | "officer" | null;
  expiresAt: Date;
}) {
  const mockDb = getMockDb();
  mockDb.select.mockReturnValue({
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockResolvedValue([row]),
    }),
  });
  mockDb.delete.mockReturnValue({
    where: vi.fn().mockResolvedValue(undefined),
  });
}

function setupDbEmpty() {
  const mockDb = getMockDb();
  mockDb.select.mockReturnValue({
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockResolvedValue([]),
    }),
  });
  mockDb.delete.mockReturnValue({
    where: vi.fn().mockResolvedValue(undefined),
  });
}

function setupDbInsert() {
  const mockDb = getMockDb();
  mockDb.insert.mockReturnValue({
    values: vi.fn().mockReturnValue({
      onConflictDoUpdate: vi.fn().mockResolvedValue(undefined),
    }),
  });
}

describe("challengeStore", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setupDbInsert();
    setupDbEmpty();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  describe("storeChallenge", () => {
    it("stores a challenge with correct expiry", async () => {
      const mockDb = getMockDb();
      const valuesFn = vi.fn().mockReturnValue({
        onConflictDoUpdate: vi.fn().mockResolvedValue(undefined),
      });
      const insertResult = { values: valuesFn };
      mockDb.insert.mockReturnValue(insertResult);

      const now = new Date("2025-01-01T12:00:00Z");
      vi.setSystemTime(now);

      await storeChallenge("test-key", "my-challenge", "customer");

      expect(mockDb.insert).toHaveBeenCalled();
      const insertCallArgs = valuesFn.mock.calls[0][0] as {
        key: string;
        challenge: string;
        credentialType: string | null;
        expiresAt: Date;
      };
      expect(insertCallArgs.key).toBe("test-key");
      expect(insertCallArgs.challenge).toBe("my-challenge");
      expect(insertCallArgs.credentialType).toBe("customer");
      expect(insertCallArgs.expiresAt.getTime()).toBe(
        now.getTime() + CHALLENGE_TTL_MS,
      );
    });

    it("stores a challenge with null credentialType", async () => {
      const mockDb = getMockDb();
      const valuesFn = vi.fn().mockReturnValue({
        onConflictDoUpdate: vi.fn().mockResolvedValue(undefined),
      });
      mockDb.insert.mockReturnValue({ values: valuesFn });

      await storeChallenge("reg-key", "reg-challenge", null);

      const args = valuesFn.mock.calls[0][0] as { credentialType: null };
      expect(args.credentialType).toBeNull();
    });
  });

  describe("consumeChallenge", () => {
    it("returns null when key does not exist", async () => {
      setupDbEmpty();
      const result = await consumeChallenge("nonexistent-key");
      expect(result).toBeNull();
    });

    it("returns challenge and deletes entry when key exists and is not expired", async () => {
      const now = new Date("2025-01-01T12:00:00Z");
      vi.setSystemTime(now);

      setupDbWithRow({
        key: "valid-key",
        challenge: "valid-challenge",
        credentialType: "officer",
        expiresAt: new Date(now.getTime() + 60_000),
      });

      const result = await consumeChallenge("valid-key");

      expect(result).not.toBeNull();
      expect(result?.challenge).toBe("valid-challenge");
      expect(result?.credentialType).toBe("officer");

      const mockDb = getMockDb();
      expect(mockDb.delete).toHaveBeenCalled();
    });

    it("returns null when challenge is expired (past TTL)", async () => {
      const now = new Date("2025-01-01T12:00:00Z");
      vi.setSystemTime(now);

      const expiredAt = new Date(now.getTime() - 1000);
      setupDbWithRow({
        key: "expired-key",
        challenge: "stale-challenge",
        credentialType: "customer",
        expiresAt: expiredAt,
      });

      vi.advanceTimersByTime(CHALLENGE_TTL_MS + 1000);

      const result = await consumeChallenge("expired-key");
      expect(result).toBeNull();
    });

    it("consumes nonce exactly once (second call returns null)", async () => {
      const now = new Date("2025-01-01T12:00:00Z");
      vi.setSystemTime(now);

      let callCount = 0;
      const mockDb = getMockDb();
      mockDb.select.mockImplementation(() => ({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockImplementation(async () => {
            callCount++;
            if (callCount === 1) {
              return [
                {
                  key: "once-key",
                  challenge: "once-challenge",
                  credentialType: "customer",
                  expiresAt: new Date(now.getTime() + 60_000),
                },
              ];
            }
            return [];
          }),
        }),
      }));
      mockDb.delete.mockReturnValue({
        where: vi.fn().mockResolvedValue(undefined),
      });

      const first = await consumeChallenge("once-key");
      const second = await consumeChallenge("once-key");

      expect(first).not.toBeNull();
      expect(second).toBeNull();
    });

    it("two concurrent nonces do not collide", async () => {
      const now = new Date("2025-01-01T12:00:00Z");
      vi.setSystemTime(now);

      const store: Record<
        string,
        {
          key: string;
          challenge: string;
          credentialType: "customer" | "officer" | null;
          expiresAt: Date;
        }
      > = {
        "key-a": {
          key: "key-a",
          challenge: "challenge-a",
          credentialType: "customer",
          expiresAt: new Date(now.getTime() + 60_000),
        },
        "key-b": {
          key: "key-b",
          challenge: "challenge-b",
          credentialType: "officer",
          expiresAt: new Date(now.getTime() + 60_000),
        },
      };

      const mockDb = getMockDb();
      mockDb.select.mockImplementation(() => ({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockImplementation(async (cond: { val: string }) => {
            const key = cond.val;
            return store[key] ? [store[key]] : [];
          }),
        }),
      }));
      mockDb.delete.mockReturnValue({
        where: vi.fn().mockResolvedValue(undefined),
      });

      const [resA, resB] = await Promise.all([
        consumeChallenge("key-a"),
        consumeChallenge("key-b"),
      ]);

      expect(resA?.challenge).toBe("challenge-a");
      expect(resA?.credentialType).toBe("customer");
      expect(resB?.challenge).toBe("challenge-b");
      expect(resB?.credentialType).toBe("officer");
    });

    it("credentialType is preserved in auth challenge", async () => {
      const now = new Date("2025-01-01T12:00:00Z");
      vi.setSystemTime(now);

      setupDbWithRow({
        key: "auth-nonce",
        challenge: "auth-challenge",
        credentialType: "officer",
        expiresAt: new Date(now.getTime() + 60_000),
      });

      const result = await consumeChallenge("auth-nonce");
      expect(result?.credentialType).toBe("officer");
    });
  });

  describe("pruneExpiredChallenges", () => {
    it("calls delete on the challenges table", async () => {
      const deleteFn = vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue(undefined),
      });
      getMockDb().delete.mockImplementation(deleteFn);

      await pruneExpiredChallenges();

      expect(deleteFn).toHaveBeenCalled();
    });
  });
});
