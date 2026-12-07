import type { Ctx } from '../ctx';
import { kstIso, newId } from '../util';

export function audit(ctx: Ctx, entity: string, entityId: string, action: string, from = '', to = '', reason = ''): void {
  ctx.db.insert('audit_logs', {
    id: newId('log'), entity, entity_id: entityId, action, from, to, user_id: ctx.user.id, at: kstIso(ctx.now), reason,
  });
}
