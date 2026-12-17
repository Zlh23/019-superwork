import type { CurrentVersionTask, ProjectMilestone } from "../../../../Backend/src/ProjectData/roadmapContract";

export function groupMilestoneTasks(milestones: ProjectMilestone[], tasks: CurrentVersionTask[]) {
  const tasksByMilestone = new Map(milestones.map(milestone => [milestone.id, [] as CurrentVersionTask[]]));
  for (const task of tasks) {
    for (const milestoneId of task.milestoneIds) tasksByMilestone.get(milestoneId)?.push(task);
  }
  return milestones.map(milestone => {
    const linkedTasks = tasksByMilestone.get(milestone.id) ?? [];
    return {
      milestone,
      tasks: [...linkedTasks.filter(task => task.status !== "completed"), ...linkedTasks.filter(task => task.status === "completed")],
    };
  });
}
