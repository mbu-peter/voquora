import { request } from "@/lib/auth";

export interface Project {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  status: "active" | "archived";
  created_at: string;
}

export interface ProjectInput {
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
