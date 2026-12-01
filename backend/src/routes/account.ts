import type { Response, Router } from 'express'
import { ApiError, displayNameValid, emailValid, passwordValid, signUpProblem } from '../contracts.js'
import { asyncRoute, body, only, type Http, type Limiter } from '../http.js'
import { sessionCookie, sessionId } from '../sessions.js'

// Sign-in/out, sign-up, profile and password routes (S2, S7, Settings).
export function accountRoutes(router: Router, http: Http) {
  const { gateway, sessions } = http
  const signIns: Limiter = new Map(), signUps: Limiter = new Map(), resets: Limiter = new Map(), passwordChanges: Limiter = new Map()

  function startSession(res: Response, cookie: string | undefined, token: string, expiresAt: number) {
    const session = sessions.create(token, expiresAt)
    sessions.remove(sessionId(cookie))
    res.setHeader('Set-Cookie', sessionCookie(session.id, session.maxAge, http.secure))
  }

  router.post('/signup', asyncRoute(async (req, res) => {
    http.sameOrigin(req)
    // Every attempt counts (success included) to limit account creation per client.
    http.throttle(signUps, req.ip || 'unknown', 5, 'sign-up')
    const input = body(req)
    if (Object.keys(input).some(key => !['displayName', 'email', 'password'].includes(key))) throw new ApiError(400, 'Unexpected sign-up fields')
    const problem = signUpProblem(input.displayName, input.email, input.password)
    if (problem) throw new ApiError(400, problem)
    const created = await gateway.signUp(String(input.email).trim().toLowerCase(), String(input.password), String(input.displayName).trim(), http.origin + '/signin')
    // The session only lets the Pending page check approval; it grants no project access.
    if (created.session) startSession(res, req.header('cookie'), created.session.token, created.session.expiresAt)
    res.status(201).json({ created: true, confirmationRequired: created.confirmationRequired, signedIn: Boolean(created.session) })
  }))

  router.post('/session', asyncRoute(async (req, res) => {
    http.sameOrigin(req)
    const ip = req.ip || 'unknown'
    http.throttle(signIns, ip, 10, 'sign-in')
    const input = body(req)
    only(input, ['email', 'password'])
    if (typeof input.email !== 'string' || input.email.length > 254 || !input.email.trim() ||
      typeof input.password !== 'string' || !input.password || input.password.length > 1024) throw new ApiError(400, 'Enter your email and password')
    const signedIn = await gateway.signIn(input.email.trim(), input.password)
    startSession(res, req.header('cookie'), signedIn.token, signedIn.expiresAt)
    signIns.delete(ip)
    res.json({ signedIn: true })
  }))

  router.delete('/session', asyncRoute(async (req, res) => {
    http.sameOrigin(req)
    sessions.remove(sessionId(req.header('cookie')))
    res.setHeader('Set-Cookie', sessionCookie('', 0, http.secure))
    res.json({ signedIn: false })
  }))

  // Any signed-in account, including Pending ones, can read its own status.
  router.get('/me', asyncRoute(async (req, res) => {
    res.json({ user: await gateway.me(http.token(req)) })
  }))

  router.patch('/me', asyncRoute(async (req, res) => {
    const token = http.token(req)
    const input = body(req)
    only(input, ['displayName'])
    if (!displayNameValid(input.displayName)) throw new ApiError(400, 'Enter a name of 80 characters or fewer.')
    const me = await gateway.me(token)
    await gateway.updateDisplayName(token, me.id, input.displayName.trim())
    res.json({ user: { ...me, displayName: input.displayName.trim() } })
  }))

  router.post('/me/password', asyncRoute(async (req, res) => {
    const token = http.token(req)
    const input = body(req)
    only(input, ['password'])
    if (!passwordValid(input.password)) throw new ApiError(400, 'Password does not meet the minimum length.')
    const me = await gateway.me(token)
    http.throttle(passwordChanges, me.id, 5, 'password change')
    await gateway.setPassword(token, input.password)
    res.json({ changed: true })
  }))

  // Always answers the same way so the response does not reveal which emails exist.
  router.post('/password/forgot', asyncRoute(async (req, res) => {
    http.sameOrigin(req)
    http.throttle(resets, req.ip || 'unknown', 5, 'password reset')
    const input = body(req)
    only(input, ['email'])
    if (!emailValid(input.email)) throw new ApiError(400, 'Enter a valid email address.')
    await gateway.requestPasswordReset(input.email.trim().toLowerCase(), http.origin + '/reset-password')
    res.json({ sent: true })
  }))

  // Completes a reset with the short-lived recovery token from the email link.
  router.post('/password/reset', asyncRoute(async (req, res) => {
    http.sameOrigin(req)
    http.throttle(resets, req.ip || 'unknown', 10, 'password reset')
    const input = body(req)
    only(input, ['accessToken', 'password'])
    if (typeof input.accessToken !== 'string' || !/^[A-Za-z0-9._-]{20,4096}$/.test(input.accessToken)) throw new ApiError(400, 'This reset link is invalid. Request a new one.')
    if (!passwordValid(input.password)) throw new ApiError(400, 'Password does not meet the minimum length.')
    await gateway.setPassword(input.accessToken, input.password)
    res.json({ reset: true })
  }))
}
