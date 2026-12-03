-- CreateTable
CREATE TABLE "DrivePoolCompetition" (
    "id" TEXT NOT NULL,
    "localDate" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "config" JSONB NOT NULL,
    "authoredBy" TEXT NOT NULL,
    "approvedBy" TEXT,
    "resultAuthor" TEXT,
    "resultApprover" TEXT,
    "results" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DrivePoolCompetition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DrivePoolEntry" (
    "id" TEXT NOT NULL,
    "competitionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "board" TEXT NOT NULL,
    "alias" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'PENDING',
    "version" INTEGER NOT NULL DEFAULT 1,
    "personHash" TEXT,
    "reviewedBy" TEXT,
    "evidenceReference" TEXT,
    "queuedAt" TIMESTAMP(3),
    "activeMatchId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DrivePoolEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DrivePoolMatch" (
    "reviewRequestedBy" TEXT,
    "reviewReason" TEXT,
    "reviewApprovedBy" TEXT,
    "id" TEXT NOT NULL,
    "competitionId" TEXT NOT NULL,
    "board" TEXT NOT NULL,
    "playerA" TEXT NOT NULL,
    "playerB" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'PLAYING',
    "version" INTEGER NOT NULL DEFAULT 1,
    "table" JSONB NOT NULL,
    "winnerUserId" TEXT,
    "endReason" TEXT,
    "deadline" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DrivePoolMatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DrivePoolShot" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "input" JSONB NOT NULL,
    "outcome" JSONB NOT NULL,
    "stateHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DrivePoolShot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DrivePoolAppeal" (
    "id" TEXT NOT NULL,
    "competitionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'OPEN',
    "resolution" TEXT,
    "resolvedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DrivePoolAppeal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DrivePoolAward" (
    "id" TEXT NOT NULL,
    "competitionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "board" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'APPROVED',
    "ledgerReference" TEXT,

    CONSTRAINT "DrivePoolAward_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DrivePoolCompetition_localDate_key" ON "DrivePoolCompetition"("localDate");

-- CreateIndex
CREATE INDEX "DrivePoolEntry_competitionId_board_state_queuedAt_idx" ON "DrivePoolEntry"("competitionId", "board", "state", "queuedAt");

-- CreateIndex
CREATE UNIQUE INDEX "DrivePoolEntry_competitionId_userId_key" ON "DrivePoolEntry"("competitionId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "DrivePoolEntry_competitionId_personHash_key" ON "DrivePoolEntry"("competitionId", "personHash");

-- CreateIndex
CREATE INDEX "DrivePoolMatch_competitionId_state_idx" ON "DrivePoolMatch"("competitionId", "state");

-- CreateIndex
CREATE UNIQUE INDEX "DrivePoolShot_matchId_version_key" ON "DrivePoolShot"("matchId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "DrivePoolAward_ledgerReference_key" ON "DrivePoolAward"("ledgerReference");

-- CreateIndex
CREATE UNIQUE INDEX "DrivePoolAward_competitionId_board_rank_key" ON "DrivePoolAward"("competitionId", "board", "rank");

-- CreateIndex
CREATE UNIQUE INDEX "DrivePoolAward_competitionId_userId_key" ON "DrivePoolAward"("competitionId", "userId");

-- AddForeignKey
ALTER TABLE "DrivePoolEntry" ADD CONSTRAINT "DrivePoolEntry_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "DrivePoolCompetition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DrivePoolMatch" ADD CONSTRAINT "DrivePoolMatch_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "DrivePoolCompetition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DrivePoolShot" ADD CONSTRAINT "DrivePoolShot_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "DrivePoolMatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DrivePoolAppeal" ADD CONSTRAINT "DrivePoolAppeal_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "DrivePoolCompetition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DrivePoolAward" ADD CONSTRAINT "DrivePoolAward_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "DrivePoolCompetition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

