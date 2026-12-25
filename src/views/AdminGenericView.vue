<script setup>
import { onMounted, onBeforeUnmount, watch } from 'vue';
import { useRoute } from 'vue-router';
import { socket, connected, reconnectCount } from '@ws/webSocket';
import { useSessionStore } from '@/stores/sessionStore';
import { useAuthStore } from '@/stores/authStore';

import SideSladierSessionStatus from '@/components/reusable/SideSladierSessionStatus.vue';
import DesktopOnlyGate from '@/components/reusable/DesktopOnlyGate.vue';

const sessionId = useRoute().params.sessionId
const store = useSessionStore()
const authStore = useAuthStore()

onMounted(async () => {
    socket.emit('session:join', sessionId, { token: authStore.getTokenForRole(sessionId, 'admin') })
    store.loadSession(sessionId)
})

onBeforeUnmount(() => {
    store.CloseWebsocketSession(sessionId)
})

watch(reconnectCount, () => {
    socket.emit('session:join', sessionId, { token: authStore.getTokenForRole(sessionId, 'admin') })
    store.loadSession(sessionId)
})

</script>

<template>
    <DesktopOnlyGate>
        <RouterView />
    </DesktopOnlyGate>

    <SideSladierSessionStatus v-if="!store.isLoading" :status="connected" :charactersIds="store.charactersIds"
        :charactersOnlineIds="store.charactersOnlineIds" :characters="store.session?.characters ?? []"
        class="fixed inset-0 top-16 pointer-events-none" @click.stop />

</template>