<script setup>
import { ref, watch, toRaw } from 'vue';
import { useRoute } from 'vue-router';
import { useSessionStore } from '@/stores/sessionStore';
import RepositoryFactory from '@http/RepositoryFactory';
import { asyncHandler } from '@utils/asyncHandler';
import { notify } from '@utils/notification';
import { socket } from '@ws/webSocket';
import { ChevronUpIcon, ChevronDownIcon, EyeIcon, EyeSlashIcon, PlusIcon } from '@heroicons/vue/24/solid';

import MasterPageNavigation from '@/components/navigations/MasterPageNavigation.vue';
import ImageEditorCompact from '@/components/reusable/ImageEditorCompact.vue';
import TextAreaReactive from '@/components/reusable/Inputs/TextAreaReactive.vue';
import DeleteButton from '@/components/reusable/Buttons/DeleteButton.vue';
import AprroveButtonWithText from '@/components/reusable/Buttons/AprroveButtonWithText.vue';
import RejectButtonWithText from '@/components/reusable/Buttons/RejectButtonWithText.vue';
import UnsavedLabel from '@/components/reusable/UnsavedLabel.vue';
import DiceLoader from '@/components/reusable/Loaders/DiceLoader.vue';

const sessionStore = useSessionStore()
const sessionId = useRoute().params.sessionId

// A dedicated local draft, saved/discarded independently of
// sessionStore.editedSession - that shared state is used by SessionPageEditor
// too, so saving through it here would also silently commit whatever
// unrelated edits an admin has pending on the main session editor tab.
const draft = ref([])
const hasUnsavedChanges = ref(false)

function loadDraft(chapters) {
    draft.value = structuredClone(toRaw(chapters ?? []))
    hasUnsavedChanges.value = false
}

watch(() => sessionStore.isLoading, (isLoading) => {
    if (!isLoading) loadDraft(sessionStore.session?.chapters)
}, { immediate: true })

function markDirty() {
    hasUnsavedChanges.value = true
}

function addChapter() {
    // A temporary client-side id, same convention LoadoutsPanel.vue uses for
    // a brand-new entry - applyPatchOps only preserves an existing Mongo
    // _id for ids that already look like one, so this gets a real _id
    // minted on save without disturbing any other chapter's id.
    draft.value.push({ id: crypto.randomUUID(), image: null, description: '', enabled: true })
    markDirty()
}

function removeChapter(id) {
    if (!confirm('Видалити цей запис?')) return
    draft.value = draft.value.filter(c => c.id !== id)
    markDirty()
}

function moveChapter(index, direction) {
    const target = index + direction
    if (target < 0 || target >= draft.value.length) return
    const [item] = draft.value.splice(index, 1)
    draft.value.splice(target, 0, item)
    markDirty()
}

function toggleEnabled(chapter) {
    chapter.enabled = !chapter.enabled
    markDirty()
}

async function save() {
    const [res, err] = await asyncHandler(RepositoryFactory.update('session', sessionId, [
        { op: 'replace', path: '/chapters', value: draft.value }
    ]))
    if (err) {
        notify({ message: err.message, type: 'error' })
        return
    }

    sessionStore.session.chapters = res.data.chapters
    // Re-sync with the server's response so newly-added chapters (which only
    // had a temporary client-side id until now) pick up their real,
    // stable id before anyone edits/reorders/deletes them again.
    loadDraft(res.data.chapters)
    // This page saves independently of sessionStore.saveSession(), which is
    // also where the "tell everyone else in the room to refresh" emit
    // normally happens - without this, only the admin's own tab would see
    // the update until a player happened to reload the page.
    socket.emit('session:updateDataNotify', sessionId)
    notify({ message: 'Записки збережено', type: 'success' })
}

function discard() {
    loadDraft(sessionStore.session?.chapters)
    notify({ message: 'Зміни анульовані', type: 'warning' })
}
</script>

<template>
    <MasterPageNavigation v-if="!sessionStore.isLoading" />

    <div v-if="sessionStore.isLoading" class="w-full h-full text-center py-6 flex flex-col gap-10 justify-center items-center">
        <DiceLoader />
    </div>

    <div v-else class="p-4 flex flex-col gap-4 max-w-3xl mx-auto">

        <div class="flex items-center gap-2">
            <AprroveButtonWithText @click="save" text="Зберегти зміни"
                :class="[!hasUnsavedChanges && 'pointer-events-none opacity-50']" />
            <RejectButtonWithText @click="discard" text="Відминити зміни"
                :class="[!hasUnsavedChanges && 'pointer-events-none opacity-50']" />
            <UnsavedLabel v-if="hasUnsavedChanges" />
        </div>

        <div v-for="(chapter, index) in draft" :key="chapter.id"
            class="flex flex-col gap-2 p-3 rounded-xl border-2"
            :class="chapter.enabled ? 'border-brand-accent' : 'border-brand-surface opacity-60'">

            <div class="flex items-center gap-2">
                <span class="font-gothic text-brand-faint shrink-0">#{{ index + 1 }}</span>

                <ImageEditorCompact v-model:image="chapter.image" @update:image="markDirty" label="Зображення" />

                <div class="ml-auto shrink-0 flex items-center gap-1">
                    <button @click="moveChapter(index, -1)" :disabled="index === 0"
                        class="w-9 h-9 flex items-center justify-center rounded-lg bg-brand-surface text-brand-text disabled:opacity-30 md:hover:cursor-pointer">
                        <ChevronUpIcon class="w-5 h-5" />
                    </button>
                    <button @click="moveChapter(index, 1)" :disabled="index === draft.length - 1"
                        class="w-9 h-9 flex items-center justify-center rounded-lg bg-brand-surface text-brand-text disabled:opacity-30 md:hover:cursor-pointer">
                        <ChevronDownIcon class="w-5 h-5" />
                    </button>
                    <button @click="toggleEnabled(chapter)" :title="chapter.enabled ? 'Вимкнути' : 'Увімкнути'"
                        class="w-9 h-9 flex items-center justify-center rounded-lg bg-brand-surface text-brand-text md:hover:cursor-pointer">
                        <EyeIcon v-if="chapter.enabled" class="w-5 h-5 text-state-success-accent" />
                        <EyeSlashIcon v-else class="w-5 h-5 text-brand-faint" />
                    </button>
                    <DeleteButton class="w-9 h-9" @click="removeChapter(chapter.id)" />
                </div>
            </div>

            <TextAreaReactive :label="`Опис запису ${index + 1}`" v-model:value="chapter.description"
                @update:value="markDirty" />
        </div>

        <button @click="addChapter"
            class="w-full flex items-center justify-center gap-2 py-3 rounded-xl border-2 border-dashed border-brand-accent text-brand-text font-gothic md:hover:cursor-pointer md:hover:bg-brand-surface">
            <PlusIcon class="w-5 h-5" />
            Додати запис
        </button>

    </div>
</template>
