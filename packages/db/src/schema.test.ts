import { describe, expect, test } from "bun:test";
import * as schema from "./schema";
import { challenges, submissions, teamMembers, teams, users } from "./schema";

test("schema exports models and api_tokens", () => {
  expect(schema.models).toBeDefined();
  expect(schema.challengeModels).toBeDefined();
  expect(schema.apiTokens).toBeDefined();
});

describe("schema exports", () => {
  test("tables", () => {
    expect(users).toBeDefined();
    expect(challenges).toBeDefined();
    expect(teams).toBeDefined();
    expect(teamMembers).toBeDefined();
    expect(submissions).toBeDefined();
  });

  test("users.role", () => {
    expect(users.role.name).toBe("role");
  });

  test("challenges metadata columns", () => {
    expect(challenges.organizer.name).toBe("organizer");
    expect(challenges.tags.name).toBe("tags");
  });

  test("teams columns", () => {
    expect(teams.slug.name).toBe("slug");
    expect(teams.captainUserId.name).toBe("captain_user_id");
  });

  test("teamMembers unique pair", () => {
    expect(teamMembers.teamId.name).toBe("team_id");
    expect(teamMembers.userId.name).toBe("user_id");
  });

  test("submissions.teamId", () => {
    expect(submissions.teamId.name).toBe("team_id");
  });
});
