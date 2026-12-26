import { Router, Request, Response } from 'express';
import { getRequestAuth } from '../http-auth.js';
import { fetchAll } from '../db.js';

const router = Router();


router.get('/me', async (req: Request, res: Response) => {
  const decoded = await getRequestAuth(req);
  if (!decoded) {
    res.status(401).json({ error: 'Not signed in' });
    return;
  }
  const profile = await fetchAll<{ id: string; username: string; avatar: string; email: string | null }>(
    `SELECT id, username, avatar, email FROM profiles WHERE id = $1`,
    [decoded.userId],
  );
  if (profile[0]) {
    res.json({ ...profile[0], online: false });
    return;
  }
  res.status(404).json({ error: 'User not found' });
});





router.get('/search', async (req: Request, res: Response) => {
  const decoded = await getRequestAuth(req);
  if (!decoded) {
    res.status(401).json({ error: 'Not signed in' });
    return;
  }
  const { q } = req.query;
  if (!q || typeof q !== 'string') {
    res.json([]);
    return;
  }
  const like = '%' + q + '%';
  const profiles = await fetchAll<{ id: string; username: string; avatar: string }>(
    `SELECT id, username, avatar
       FROM profiles
       WHERE is_system = FALSE
         AND LOWER(username) LIKE LOWER($1)
       LIMIT 20`,
    [like],
  );
  res.json(profiles.map(p => ({ ...p, online: false })));
});

export default router;
