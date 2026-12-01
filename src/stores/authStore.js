import { defineStore } from 'pinia'
import { ref } from 'vue'

const STORAGE_KEY = 'session_tokens'

function loadTokens() {
    try {
        return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}
    } catch {
        return {}
    }
}

function persistTokens(tokens) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(tokens))
    } catch {
        // localStorage unavailable (private mode, etc.) - tokens stay in-memory only
    }
}

function decodePayload(token) {
    try {
        return JSON.parse(atob(token.split('.')[1]))
    } catch {
        return null
    }
}

export const useAuthStore = defineStore('auth', () => {
    // Keyed by sessionId, then by role - an admin and a player login for the
    // same session are independent now. Used to silently keep only the
    // "highest" role per session, which meant logging in as a player while
    // an admin token was already cached for that session did nothing at all
    // (the GM could never actually see what a player sees).
    const tokens = ref(loadTokens())

    function setToken(sessionId, token) {
        const role = decodePayload(token)?.role
        if (!role) return

        tokens.value[sessionId] = { ...(tokens.value[sessionId] ?? {}), [role]: token }
        persistTokens(tokens.value)
    }

    // Omit `role` to drop every token for this session (e.g. the session
    // itself was deleted).
    function clearToken(sessionId, role = null) {
        if (role) {
            if (tokens.value[sessionId]) {
                const { [role]: _removed, ...rest } = tokens.value[sessionId]
                tokens.value[sessionId] = rest
            }
        } else {
            delete tokens.value[sessionId]
        }
        persistTokens(tokens.value)
    }

    function getToken(sessionId, role) {
        const token = tokens.value[sessionId]?.[role]
        if (!token) return null

        const payload = decodePayload(token)
        if (!payload?.exp || payload.exp * 1000 <= Date.now()) {
            clearToken(sessionId, role)
            return null
        }

        return token
    }

    // The token to actually send for a request/route that wants `role`. An
    // admin token still covers a 'user' request (previewing a player route
    // with nothing but an admin login) - but only as a fallback: a real
    // player login for this session always takes priority, so once you've
    // logged in as a player you genuinely see what a player sees instead of
    // silently staying on the admin token.
    function getTokenForRole(sessionId, role) {
        if (role === 'user') return getToken(sessionId, 'user') ?? getToken(sessionId, 'admin')
        return getToken(sessionId, role)
    }

    function hasRole(sessionId, role) {
        return !!getTokenForRole(sessionId, role)
    }

    return {
        setToken,
        clearToken,
        getToken,
        getTokenForRole,
        hasRole
    }
})
