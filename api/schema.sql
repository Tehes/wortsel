CREATE TABLE IF NOT EXISTS words (
    word TEXT PRIMARY KEY,
    active INTEGER NOT NULL DEFAULT 1,
    total INTEGER NOT NULL DEFAULT 0,
    tries1 INTEGER NOT NULL DEFAULT 0,
    tries2 INTEGER NOT NULL DEFAULT 0,
    tries3 INTEGER NOT NULL DEFAULT 0,
    tries4 INTEGER NOT NULL DEFAULT 0,
    tries5 INTEGER NOT NULL DEFAULT 0,
    tries6 INTEGER NOT NULL DEFAULT 0,
    fail INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT,
    CHECK (total = tries1 + tries2 + tries3 + tries4 + tries5 + tries6 + fail)
);

CREATE INDEX IF NOT EXISTS word_ranking ON words (active, total, word);
CREATE INDEX IF NOT EXISTS last_update ON words (updated_at);
