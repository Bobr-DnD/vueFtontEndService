import { defineStore } from 'pinia'
import { ref } from 'vue'

import RepositoryFactory from '@http/RepositoryFactory'
import { socket } from '@ws/webSocket'
import { asyncHandler } from '@utils/asyncHandler'
import { toNewFight } from '@utils/objects.dto'
import { notify } from '@utils/notification'

// fight:move/setStatus/adminUpdate are otherwise fire-and-forget - a dropped
// or errored request had no client-visible signal at all (the UI just never
// updated that token, with nothing telling the user it didn't apply). This
// wraps the ack so every caller gets the same "tell the user it failed"
// behavior whether the server answered with ok:false or never answered at all.
const ACK_TIMEOUT_MS = 8000

function emitWithAck(event, payload, callback) {
    let settled = false
    const timeoutId = setTimeout(() => {
        if (settled) return
        settled = true
        notify({ message: 'Сервер не відповідає. Спробуйте ще раз.', type: 'error' })
        if (typeof callback === 'function') callback({ ok: false })
    }, ACK_TIMEOUT_MS)

    socket.emit(event, payload, (ack) => {
        if (settled) return
        settled = true
        clearTimeout(timeoutId)
        if (ack?.ok === false) {
            notify({ message: 'Не вдалося застосувати зміну. Спробуйте ще раз.', type: 'error' })
        }
        if (typeof callback === 'function') callback(ack)
    })
}

export const useFightStore = defineStore('fight', () => {

    const fight = ref(null)
    const activeFightInfo = ref(null) // {id, name} | null - lightweight, drives the "Open Fight" entry point
    const isLoading = ref(true)

    // REST - lightweight check, doesn't require joining the fight itself
    async function checkActiveFight() {
        const [res, err] = await asyncHandler(
            RepositoryFactory.get('fight/active')
        )
        if (err) return
        activeFightInfo.value = res.data
    }

    // REST - admin fight library management (AdminFightEditor)
    async function listFights() {
        return asyncHandler(RepositoryFactory.get('fight'))
    }

    async function getFightById(id) {
        return asyncHandler(RepositoryFactory.getById('fight', id))
    }

    async function createFight(data) {
        return asyncHandler(RepositoryFactory.create('fight', data))
    }

    async function deleteFightById(id) {
        return asyncHandler(RepositoryFactory.delete('fight', id))
    }

    // WS - live battle state. fightId is only meaningful for the GM live
    // view (/admin/:sessionId/fight/:fightId/live) - it pins the join to that
    // exact fight instead of "whichever one happens to be flagged active",
    // so editing the board always targets the fight you actually navigated
    // to. Players never pass it: they only ever see the session's active fight.
    function joinFight(sessionId, fightId = null, callback) {
        isLoading.value = true
        socket.emit('fight:join', { sessionId, fightId }, callback)
    }

    function leaveFight() {
        fight.value = null
    }

    // Admin-only - free positioning, no AP/path cost.
    function move(sessionId, fightId, targetType, targetId, tileId, callback) {
        emitWithAck('fight:move', { sessionId, fightId, targetType, targetId, tileId }, callback)
    }

    // Same targeting rule as move: admin can adjust it on anyone, a player
    // only on their own connected character. Statuses stack - delta +1 adds
    // one stack of statusName, -1 removes one.
    function setStatus(sessionId, fightId, targetType, targetId, statusName, delta, callback) {
        emitWithAck('fight:setStatus', { sessionId, fightId, targetType, targetId, statusName, delta }, callback)
    }

    function adminUpdate(sessionId, fightId, ops, callback) {
        emitWithAck('fight:adminUpdate', { sessionId, fightId, ops }, callback)
    }

    function setActive(sessionId, fightId) {
        socket.emit('fight:setActive', { sessionId, fightId })
    }

    function deactivate(sessionId, fightId) {
        socket.emit('fight:deactivate', { sessionId, fightId })
    }

    function onFightJoin(data) {
        fight.value = data ? toNewFight(data) : null
        isLoading.value = false
    }

    function onFightUpdateNotify(data) {
        fight.value = data ? toNewFight(data) : null
    }

    function onSetActiveNotify(info) {
        activeFightInfo.value = info
    }

    socket.on('fight:join', onFightJoin)
    socket.on('fight:updateNotify', onFightUpdateNotify)
    socket.on('fight:setActiveNotify', onSetActiveNotify)

    return {
        fight,
        activeFightInfo,
        isLoading,
        checkActiveFight,
        listFights,
        getFightById,
        createFight,
        deleteFightById,
        joinFight,
        leaveFight,
        move,
        setStatus,
        adminUpdate,
        setActive,
        deactivate
    }
})
