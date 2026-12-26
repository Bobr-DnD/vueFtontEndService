<script setup>
import { computed } from 'vue';
import { useSessionStore } from '@/stores/sessionStore';

import SessionViewNavigtaion from '@/components/navigations/SessionViewNavigtaion.vue';
import DiceLoader from '@/components/reusable/Loaders/DiceLoader.vue';

const sessionStore = useSessionStore()

// Array order is display order - admin's up/down controls reorder this same
// array, so filtering (not re-sorting) is all that's needed here.
const visibleChapters = computed(() => (sessionStore.session?.chapters ?? []).filter(c => c.enabled))
</script>

<template>
    <SessionViewNavigtaion v-if="!sessionStore.isLoading" />

    <div v-if="sessionStore.isLoading" class="w-full h-full text-center py-6 flex flex-col gap-10 justify-center items-center">
        <DiceLoader />
    </div>

    <div v-else class="p-2 sm:p-4 flex flex-col items-center gap-4">
        <div class="w-full max-w-7xl flex flex-col gap-4">

            <div v-for="chapter in visibleChapters" :key="chapter.id"
                class="w-full p-3 sm:p-4 rounded-xl border-2 sm:border-4 border-brand-base bg-brand-surface shadow-[0_0_35px_rgba(0,0,0,0.6)] flex flex-col gap-3">
                <img v-if="chapter.image" :src="chapter.image" alt="" class="w-full rounded-lg" />
                <p class="whitespace-pre-wrap font-gothic text-brand-text">{{ chapter.description }}</p>
            </div>

            <div v-if="!visibleChapters.length"
                class="w-full h-[50vh] flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-brand-accent text-brand-faint font-gothic text-lg">
                <span>Записів ще немає</span>
            </div>

        </div>
    </div>
</template>
