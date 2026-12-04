-- CreateEnum
CREATE TYPE "CoreAgentConnectionStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED');

-- AlterTable
ALTER TABLE "core_conversations" ADD COLUMN     "connectionId" UUID,
ALTER COLUMN "collaborationId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "core_agent_connections" (
    "id" UUID NOT NULL,
    "requesterUserId" UUID NOT NULL,
    "recipientUserId" UUID NOT NULL,
    "status" "CoreAgentConnectionStatus" NOT NULL DEFAULT 'PENDING',
    "note" TEXT,
    "respondedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "core_agent_connections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "core_agent_connections_recipientUserId_status_idx" ON "core_agent_connections"("recipientUserId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "core_agent_connections_requesterUserId_recipientUserId_key" ON "core_agent_connections"("requesterUserId", "recipientUserId");

-- CreateIndex
CREATE INDEX "core_conversations_connectionId_idx" ON "core_conversations"("connectionId");

-- AddForeignKey
ALTER TABLE "core_agent_connections" ADD CONSTRAINT "core_agent_connections_requesterUserId_fkey" FOREIGN KEY ("requesterUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_agent_connections" ADD CONSTRAINT "core_agent_connections_recipientUserId_fkey" FOREIGN KEY ("recipientUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "core_conversations" ADD CONSTRAINT "core_conversations_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "core_agent_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
