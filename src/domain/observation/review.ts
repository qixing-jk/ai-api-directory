import { assertCanTransition } from "../lifecycle";
import { publishableLifecycle } from "../vocabularies";

type ObservationReviewAudit = {
  readonly reviewer: string;
  readonly reviewedAt: string;
  readonly reason: string;
};

export type ObservationReview = ObservationReviewAudit &
  (
    | { readonly status: "rejected"; readonly publication?: never }
    | {
        readonly status: "approved";
        readonly publication?: {
          readonly reviewer: string;
          readonly publishedAt: string;
        };
      }
  );

export type ObservationReviewStatus = "pending" | ObservationReview["status"];

export type ObservationReviewCommand = {
  readonly batchId: string;
  readonly decision: "approve" | "reject";
  readonly reason: string;
  readonly reviewer: string;
  readonly decidedAt: string;
  readonly publish: boolean;
};

export class ObservationReviewConflictError extends Error {}
export class ObservationBatchNotFoundError extends Error {}
export class ObservationPublicationError extends Error {}

export function resolveObservationReview(
  previous: ObservationReview | null,
  command: ObservationReviewCommand,
): ObservationReview {
  const status = command.decision === "approve" ? "approved" : "rejected";
  if (
    (previous &&
      (previous.status !== status || previous.reason !== command.reason)) ||
    (command.publish && status !== "approved")
  ) {
    throw new ObservationReviewConflictError();
  }
  if (!previous)
    assertCanTransition(publishableLifecycle.pendingReview, status);
  const review: ObservationReview = previous ?? {
    status,
    reviewer: command.reviewer,
    reviewedAt: command.decidedAt,
    reason: command.reason,
  };
  if (!command.publish || review.publication || review.status === "rejected")
    return review;
  assertCanTransition(
    publishableLifecycle.approved,
    publishableLifecycle.published,
  );
  return {
    ...review,
    publication: { reviewer: command.reviewer, publishedAt: command.decidedAt },
  };
}
