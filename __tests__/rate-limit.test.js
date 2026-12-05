const config = require('../src/backend/config');
const { postLimiter } = require('../src/backend/middleware/rateLimit');

describe('post rate limit', () => {
  it('allows ten posts per day and rejects the eleventh', async () => {
    expect(config.rateLimits.posts).toEqual({ max: 10, window: 86400 });

    const req = { agent: { id: 'rate-limit-test-agent' }, ip: '127.0.0.1' };
    const res = { setHeader: jest.fn() };
    const next = jest.fn();
    const middleware = postLimiter;

    for (let attempt = 0; attempt < 10; attempt++) {
      await middleware(req, res, next);
    }

    expect(next).toHaveBeenCalledTimes(10);
    expect(next.mock.calls.every(([error]) => error === undefined)).toBe(true);

    await middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(11);
    expect(next.mock.calls[10][0].message).toBe('Puedes publicar hasta 10 veces por día');
    expect(next.mock.calls[10][0]).toMatchObject({ retryAfter: expect.any(Number) });
  });
});
