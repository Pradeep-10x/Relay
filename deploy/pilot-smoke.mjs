import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

// Run only against a disposable local API and database.
const port = Number(process.env.RELAY_TEST_PORT ?? 5000);
assert(Number.isInteger(port) && port > 0 && port < 65536);
const api = `http://127.0.0.1:${port}/api/v1`;

async function request(method, path, actor, data, expected = 200) {
  const headers = { "Content-Type": "application/json" };
  if (actor) headers.Authorization = `Bearer ${actor.token}`;
  const response = await fetch(api + path, {
    method,
    headers,
    body: data === undefined ? undefined : JSON.stringify(data),
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(response.status, expected, `${method} ${path.split("?")[0]} returned ${response.status}`);
  return response.status === 204 ? undefined : response.json();
}

async function register() {
  const username = `test${randomUUID().replaceAll("-", "").slice(0, 12)}`;
  const data = await request("POST", "/auth/register", undefined, {
    username, email: `${username}@example.test`, name: "Pilot test", password: "RelaySmoke123!",
  }, 201);
  return { token: data.accessToken, user: data.user };
}

const owner = await register();
const teammate = await register();
const { workspace } = await request("POST", "/workspace/create", owner, { name: "Pilot smoke" }, 201);
const project = await request("POST", `/project/${workspace.id}/create`, owner, { name: "Pilot board" }, 201);
const { invite } = await request("POST", `/workspace/${workspace.id}/invite`, owner);
const preview = await request("GET", `/workspace/invite/${invite.token}`, teammate);
assert.equal(preview.workspace.id, workspace.id);
await request("POST", `/workspace/${invite.token}/join`, teammate);

const board = `/projects/${project.id}`;
const team = `/workspace/${workspace.id}`;
const projects = `/project/${workspace.id}`;

const first = await request("POST", `${board}/issues`, owner, { title: "Review handoff", assigneeId: owner.user.id }, 201);
const second = await request("POST", `${board}/issues`, owner, { title: "Blocking work" }, 201);
assert.deepEqual(await request("GET", projects, teammate), []);
assert.deepEqual((await request("GET", `${team}/search?q=Blocking`, teammate)).issues, []);
await request("GET", `${board}/kanban`, teammate, undefined, 403);
await request("POST", `/project/${project.id}/add-member`, owner, { email: teammate.user.email, role: "MEMBER" }, 201);

const summaries = await request("GET", `${projects}/summaries`, teammate);
assert.equal(summaries[0].id, project.id);
assert(!Object.hasOwn(summaries[0], "Issues"));
const initial = await request("GET", `${board}/kanban`, teammate);
const state = name => initial.states.find(item => item.name === name).id;

await request("PATCH", `/issues/${second.id}/state`, teammate, {
  targetStateId: state("OPEN"), beforeIssueId: first.id, version: second.version,
});
const reordered = await request("GET", `${board}/kanban`, teammate);
assert.deepEqual(reordered.board.OPEN.map(issue => issue.id), [second.id, first.id]);

await request("POST", `/issues/${first.id}/dependencies`, teammate, { blockerId: second.id }, 201);
await request("POST", `/issues/${second.id}/dependencies`, teammate, { blockerId: first.id }, 409);
await request("PATCH", `/issues/${first.id}`, owner, { reviewerId: teammate.user.id });
const submitted = await request("PATCH", `/issues/${first.id}/state`, owner, { targetStateId: state("REVIEW") });
const queue = await request("GET", `${team}/work?scope=review`, teammate);
assert.equal(queue.issues[0].id, first.id);
await request("PATCH", `/issues/${first.id}/review`, teammate, { version: submitted.version, decision: "approve" }, 403);

const changes = await request("PATCH", `/issues/${first.id}/review`, teammate, {
  version: submitted.version, decision: "request_changes", reason: "Update the acceptance criteria.",
});
assert.equal(changes.stateId, state("IN_PROGRESS"));
const inbox = await request("GET", "/notifications", owner);
assert(inbox.some(item => item.type === "REVIEW_CHANGES_REQUESTED" && item.issue?.id === first.id));
await request("PATCH", `/project/${project.id}/review-policy`, owner, { reviewerCanApprove: true });

const resubmitted = await request("PATCH", `/issues/${first.id}/state`, owner, { targetStateId: state("REVIEW") });
const approval = { version: resubmitted.version, decision: "approve" };
await request("PATCH", `/issues/${first.id}/review`, teammate, approval, 409);
await request("PATCH", `/issues/${second.id}/state`, owner, { targetStateId: state("DONE") });
const approved = await request("PATCH", `/issues/${first.id}/review`, teammate, approval);
assert.equal(approved.stateId, state("DONE"));
assert.equal((await request("GET", `${team}/overview`, owner)).resolvedIssues, 2);

const stroke = { id: randomUUID(), color: "#123456", width: 4, points: [{ x: 25, y: 50 }] };
await request("POST", `${board}/whiteboard/strokes`, teammate, stroke, 204);
await request("POST", `${board}/whiteboard/strokes`, teammate, stroke, 204);
assert.deepEqual((await request("GET", `${board}/whiteboard`, owner)).board, [stroke]);
await request("DELETE", `${board}/whiteboard`, owner, undefined, 204);
assert.deepEqual((await request("GET", `${board}/whiteboard`, teammate)).board, []);

const captured = await request("POST", `${board}/issues`, teammate, { title: "Captured from Open" }, 201);
await request("PATCH", `/issues/${captured.id}`, teammate, {
  dueDate: "2027-01-15T18:00:00.000Z", assigneeId: teammate.user.id, version: captured.version,
});
const lead = await register();
await request("POST", `${team}/add`, owner, { email: lead.user.email, role: "ADMIN" });
const leadProject = await request("POST", `${projects}/create`, lead, { name: "Project ownership handoff" }, 201);
await request("DELETE", `${team}/remove-member`, owner, { memberId: lead.user.id });
const ownProjects = await request("GET", `${projects}/summaries`, owner);
assert(ownProjects.some(item => item.id === leadProject.id && item.role === "OWNER"));

await request("DELETE", `${team}/remove-member`, owner, { memberId: teammate.user.id });
await request("GET", `/issues/${first.id}`, teammate, undefined, 403);
await request("GET", `${board}/whiteboard`, teammate, undefined, 403);
assert.deepEqual(await request("GET", "/notifications", teammate), []);
console.log("Pilot workflow passed: invitation, visibility, work queue, review, board order, drawing and revocation.");
