ALTER TABLE "Project" ADD COLUMN "reviewerCanApprove" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Issue" ADD COLUMN "reviewerId" TEXT;
ALTER TABLE "Issue" ADD CONSTRAINT "Issue_reviewerId_fkey"
  FOREIGN KEY ("reviewerId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Issue_reviewerId_idx" ON "Issue" ("reviewerId");
ALTER TYPE "NotificationType" ADD VALUE 'REVIEW_REQUESTED';
ALTER TYPE "NotificationType" ADD VALUE 'REVIEW_CHANGES_REQUESTED';
