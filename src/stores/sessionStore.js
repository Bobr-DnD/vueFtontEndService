import { defineStore } from 'pinia'
import { ref, computed, toRaw } from 'vue'
import { useRouter } from 'vue-router'

import RepositoryFactory from '@http/RepositoryFactory'
import { socket, connected } from '@ws/webSocket';
import { asyncHandler } from '@utils/asyncHandler';
import { useAuthStore } from '@/stores/authStore';

import { notifySyncSuccess, notify } from '@utils/notification';
import { toNewSession } from '@utils/objects.dto';


export const useSessionStore = defineStore('session', () => {

    const authStore = useAuthStore()
    const session = ref(null)
    const editedSession = ref(null)
    const isLoading = ref(true)
    const networkError = ref(false)
    const charactersOnlineIds = ref([])
    const charactersIds = ref([])
    const unsavedChanges = ref(false)
    const dirtyFields = ref(new Set())
    const router = useRouter()

    // API calls
    async function loadSession(sessionId) {
        // A reconnect re-fetches the same session to resync state after a drop
        // (e.g. phone screen lock) - that should happen quietly in the background,
        // not re-trigger the full-page loader when we already have data to show.
        const isFreshSession = session.value?.id !== sessionId
        if (isFreshSession) isLoading.value = true

        const [res, err] = await asyncHandler(
            RepositoryFactory.getById('session', sessionId)
        )
        if (err) {
            networkError.value = true
            if (isFreshSession) isLoading.value = false
            return
        }

        session.value = toNewSession(res.data)
        charactersIds.value = session.value.characters.map(el => { return { id: el.id, name: el.name } })

        copySession()
        if (isFreshSession) isLoading.value = false
    }

    async function saveSession(sessionId) {
        const [res, err] = await asyncHandler(
            RepositoryFactory.update('session', sessionId, buildOps())
        )
        if (err) if (err) {
            networkError.value = true
            isLoading.value = false
            return
        }

        session.value = toNewSession(res.data)
        copySession()

        socket.emit('session:updateDataNotify', res.data.id)
    }

    async function deleteSession(sessionId) {

        const confirmSwitch = confirm('Видалити сесію?')
        if (!confirmSwitch) return

        const [res, err] = await asyncHandler(
            RepositoryFactory.delete('session', sessionId)
        )
        if (err) return

        else if (res.data.status) notify({ message: 'Сесію видалено', type: 'success' })
        CloseWebsocketSession(sessionId)
        authStore.clearToken(sessionId)
        router.push('/')
    }

    async function changePassword(sessionId, newPass, oldPass, field = 'password') {

        const [res, err] = await asyncHandler(
            RepositoryFactory.changepass('session', sessionId, { password: oldPass, passwordNew: newPass, field })
        )
        if (err) return

        if (res.data.success) notify({ message: res.data.message, type: 'success' })

    }

    // WS communication

    function CloseWebsocketSession(sessionId) {
        socket.emit('session:leave', sessionId)
        socket.off('session:updateDataNotify', onSessionUpdateDataNotify)
        socket.off('session:update', onSessionUpdate)
        socket.off('character:updateDataNotify', onCharacterUpdateDataNotify)
        socket.off('error', onSocketError)
        socket.off('disconnect', onSocketDisconnect)
        session.value = null
    }

    function onSessionUpdateDataNotify(newSession) {
        session.value = toNewSession(newSession)

        // editedSession is a frozen draft (only refreshed on load/save/discard)
        // so the admin's own in-progress edits elsewhere in the editor survive
        // a live update - but sharedFields is multiplayer-edited data (a
        // player, or another admin tab, can change it at any moment) and
        // should track the live value as long as this admin hasn't started
        // editing it themselves.
        if (editedSession.value && !dirtyFields.value.has('sharedFields')) {
            editedSession.value.sharedFields = session.value.sharedFields
        }

        notifySyncSuccess()
    }

    function onSessionUpdate(session) {
        const room = session.room
        charactersOnlineIds.value = []

        if (room) {
            // "online" means a character is actively connected - the viewer's
            // own role doesn't matter, since an admin can open a character page
            // too (the router lets an admin token satisfy a /session/ route).
            charactersOnlineIds.value = room.members.filter(el => el[1].userId).map(el => el[1].userId)
        }
    }

    function onSocketError(message) {
        console.warn(message);
        notify({message: message, type: 'error'})
    }

    function onSocketDisconnect() {
        charactersOnlineIds.value = []
    }

    // character:updateDataNotify only ever reaches the character's own owning
    // socket and (separately) admin sockets via session:updateDataNotify - a
    // player's own session.characters cache had nothing keeping it in sync
    // with their own edits unless FightPageView happened to be mounted at the
    // time (it has its own copy of this same sync, scoped to its lifecycle).
    // Owning it here instead means every character edit - from CharacterPageView,
    // FightPageView, or anywhere else - keeps this shared cache fresh regardless
    // of which view is open, so switching views never shows (or re-saves) stale data.
    function onCharacterUpdateDataNotify(character) {
        if (!session.value) return
        const idx = session.value.characters.findIndex(c => c.id === character.id)
        if (idx !== -1) session.value.characters[idx] = character
    }

    socket.on('session:updateDataNotify', onSessionUpdateDataNotify)
    socket.on('session:update', onSessionUpdate)
    socket.on('character:updateDataNotify', onCharacterUpdateDataNotify)
    socket.on('error', onSocketError)
    socket.on('disconnect', onSocketDisconnect)

    //service functions
    function copySession() {
        // editedSession now matches session exactly, so nothing is unsaved -
        // loadSession relies on this to clear stale state from a prior edit
        // that was never saved or discarded (e.g. navigating away mid-edit).
        editedSession.value = (structuredClone(toRaw(session.value)))
        dirtyFields.value = new Set()
        unsavedChanges.value = false
    }

    function markUnsaved() {
        unsavedChanges.value = true
    }

    function markDirty(field) {
        dirtyFields.value.add(field)
        markUnsaved()
    }

    function buildOps() {
        return [...dirtyFields.value].map(field => ({
            op: 'replace',
            path: `/${field}`,
            value: toRaw(editedSession.value)[field]
        }))
    }

    function discardChanges() {
        copySession()
        notify({ message: 'Зміни анульовані', type: 'warning' })
    }

    //mutation functions

    function changeImage(image) {
        editedSession.value.image = image
        markDirty('image')
    }

    function addCustomField(object) {
        editedSession.value.customFields.push(object)
        markDirty('customFields')
    }

    function removeCustomField(id) {
        editedSession.value.customFields = editedSession.value.customFields.filter(el => el.id !== id)
        markDirty('customFields')
    }

    return {
        session,
        editedSession,
        isLoading,
        unsavedChanges,
        dirtyFields,
        charactersOnlineIds,
        charactersIds,
        networkError,
        loadSession,
        markUnsaved,
        markDirty,
        saveSession,
        deleteSession,
        changePassword,
        discardChanges,
        changeImage,
        addCustomField,
        removeCustomField,
        CloseWebsocketSession
    }

})