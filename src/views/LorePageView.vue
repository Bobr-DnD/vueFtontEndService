<script setup>
import { computed } from 'vue';
import { useSessionStore } from '@/stores/sessionStore';

import SessionViewNavigtaion from '@/components/navigations/SessionViewNavigtaion.vue';
import LoreDocument from '@/components/reusable/LoreDocument.vue';
import DiceLoader from '@/components/reusable/Loaders/DiceLoader.vue';

const sessionStore = useSessionStore()

const updatedAtLabel = computed(() => {
    if (!sessionStore.session?.loreUpdatedAt) return null
    return new Date(sessionStore.session.loreUpdatedAt).toLocaleString('uk-UA')
})
</script>

<template>
    <SessionViewNavigtaion v-if="!sessionStore.isLoading" />

    <div v-if="sessionStore.isLoading" class="w-full h-full text-center py-6 flex flex-col gap-10 justify-center items-center">
        <DiceLoader />
    </div>

    <div v-else class="p-2 sm:p-4 flex flex-col items-center gap-4">
        <span v-if="updatedAtLabel" class="text-sm text-brand-faint font-gothic">Оновлено: {{ updatedAtLabel }}</span>

        <LoreDocument :pdfUrl="sessionStore.session?.lorePdfUrl" />
    </div>
</template>
