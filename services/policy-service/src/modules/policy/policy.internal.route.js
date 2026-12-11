const { timingSafeEqual } = require('node:crypto');
const { Router } = require('express');
const prisma = require('../../config/db');

const router = Router();
const published = { isActive: true, content: { not: null }, publishedAt: { not: null } };
const fields = { id: true, code: true, title: true, content: true, publishedAt: true };
const publication = ({ id, ...row }) => ({ policyId: id, ...row });

router.use((req, res, next) => {
  const configured = process.env.INTERNAL_SERVICE_KEY?.trim();
  if (!configured) return res.status(503).json({ success: false, message: 'Internal key unavailable' });
  const expected = Buffer.from(configured);
  const provided = Buffer.from(req.get('X-Internal-Service-Key')?.trim() || '');
  if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
    return res.status(401).json({ success: false, message: 'Unauthorized internal service call' });
  }
  next();
});

router.get('/chat/policies', async (_req, res) => {
  const rows = await prisma.storePolicy.findMany({ where: published, select: fields, orderBy: { code: 'asc' } });
  res.json({ success: true, data: rows.map(publication) });
});

router.get('/chat/policies/:id', async (req, res) => {
  const id = req.params.id;
  const data = await prisma.$transaction(async tx => {
    const row = await tx.storePolicy.findFirst({ where: { id, ...published }, select: fields });
    const { _max } = await tx.outboxEvent.aggregate({
      where: { aggregateType: 'STORE_POLICY', aggregateId: id }, _max: { aggregateVersion: true },
    });
    return { publication: row ? publication(row) : null, version: (_max.aggregateVersion ?? 0n).toString() };
  }, { isolationLevel: 'RepeatableRead' });
  res.json({ success: true, data });
});

module.exports = router;
