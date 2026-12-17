import { request } from "@/lib/auth";

export interface Member {
  name: string;
  email: string | null;
  role: string;
}

export interface ProjectDetails {
  kind: string;
  client: string;
  goal: string;
  audience: string;
  starts: string | null;
  ends: string | null;
  color: string;
  team: Member[];
}

export interface Project {
  details: ProjectDetails | null;
  id: number;
  name: string;
  slug: string;
  description: string | null;
  status: "active" | "archived";
  created_at: string;
}

export interface ProjectInput {
  details?: ProjectDetails;
  name: string;
  description: string | null;
}

export function listProjects(includeArchived = false) {
  return request<Project[]>(`/projects?include_archived=${includeArchived}`);
}

export function createProject(data: ProjectInput) {
  return request<Project>("/projects", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export function updateProject(
  id: number,
  data: Partial<ProjectInput & Pick<Project, "status">>,
) {
  return request<Project>(`/projects/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}
