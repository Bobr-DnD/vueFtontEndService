<script setup>
import { ref, computed } from 'vue';
import { useRoute } from 'vue-router';
import { useSessionStore } from '@/stores/sessionStore';
import RepositoryFactory from '@http/RepositoryFactory';
import { asyncHandler } from '@utils/asyncHandler';
import { notify } from '@utils/notification';
import { socket } from '@ws/webSocket';

import MasterPageNavigation from '@/components/navigations/MasterPageNavigation.vue';
import PdfEditor from '@/components/reusable/PdfEditor.vue';
import LoreDocument from '@/components/reusable/LoreDocument.vue';
import DiceLoader from '@/components/reusable/Loaders/DiceLoader.vue';

const sessionStore = useSessionStore()
const sessionId = useRoute().params.sessionId

// This page commits straight away on every upload/delete instead of going
// through sessionStore's editedSession/dirtyFields/saveSession flow (the one
// SessionPageEditor.vue uses) - that flow is shared session-wide, so saving
// here would also silently commit whatever unrelated, still-unsaved edits an
// admin happens to have pending on the main session editor tab.
const pdf = computed({
    get: () => sessionStore.session?.lorePdfUrl ?? null,
    set: (value) => updateLore(value)
})

async function updateLore(value) {
    const updatedAt = new Date().toISOString()

    const [, err] = await asyncHandler(RepositoryFactory.update('session', sessionId, [
        { op: 'replace', path: '/lorePdfUrl', value },
        { op: 'replace', path: '/loreUpdatedAt', value: updatedAt }
    ]))

    if (err) {
        notify({ message: err.message, type: 'error' })
        return
    }

    sessionStore.session.lorePdfUrl = value
    sessionStore.session.loreUpdatedAt = updatedAt
    // This page saves independently of sessionStore.saveSession() (see the
    // note above), which is also where the "tell everyone else in the room
    // to refresh" emit normally happens - without this, only the admin's own
    // tab would see the update until a player happened to reload the page.
    socket.emit('session:updateDataNotify', sessionId)
    notify({ message: value ? 'Лор оновлено' : 'Лор видалено', type: 'success' })
}

const updatedAtLabel = computed(() => {
    if (!sessionStore.session?.loreUpdatedAt) return null
    return new Date(sessionStore.session.loreUpdatedAt).toLocaleString('uk-UA')
})
</script>

<template>
    <MasterPageNavigation v-if="!sessionStore.isLoading" />

    <div v-if="sessionStore.isLoading" class="w-full h-full text-center py-6 flex flex-col gap-10 justify-center items-center">
        <DiceLoader />
    </div>

    <div v-else class="p-2 sm:p-4 flex flex-col items-center gap-4">
        <PdfEditor v-model:pdf="pdf" label="лор" />

        <span v-if="updatedAtLabel" class="text-sm text-brand-faint font-gothic">Оновлено: {{ updatedAtLabel }}</span>

        <LoreDocument :pdfUrl="sessionStore.session?.lorePdfUrl" />
    </div>
</template>
