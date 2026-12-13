import { ResourceTable } from '../management/Resources';
export function CourseStages({ courseId }: { courseId: string }) {
  return (
    <ResourceTable
      key={courseId}
      resource={{
        list: 'course-stages',
        detail: 'course-stages/{id}',
        columns: ['title', 'sort', 'unlockRule'],
        write: 'ecosystem_learning:write',
        idempotent: true,
        filters: [],
        createPreset: () => ({ courseId, sort: 0, unlockRule: 'OPEN' }),
        actions: [
          {
            title: ['为学员解锁', 'Unlock for a learner'],
            route: 'course-stages/{id}/unlock',
            method: 'post',
            permission: 'ecosystem_learning:write',
            idempotent: true,
            fields: ['userId', 'reason'],
          },
        ],
      }}
      initialFilters={{ targetId: courseId }}
    />
  );
}
export function CourseSkills() {
  return (
    <ResourceTable
      resource={{
        list: 'skill-nodes',
        detail: 'skill-nodes/{id}',
        columns: ['code', 'name', 'level', 'sectionCode', 'prerequisites'],
        write: 'ecosystem_learning:write',
        idempotent: true,
        filters: ['q', 'category'],
        createPreset: () => ({ level: 'L1', prerequisites: [] }),
      }}
    />
  );
}
