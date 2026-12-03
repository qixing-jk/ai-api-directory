import {
  observationPreflight,
  observationStatus,
  receiveObservations,
} from "~/server/observations/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return observationStatus();
}

export function OPTIONS() {
  return observationPreflight();
}

export async function POST(request: Request) {
  return receiveObservations(request);
}
