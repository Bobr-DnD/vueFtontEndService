<script setup>
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeftIcon, HandRaisedIcon } from '@heroicons/vue/24/solid'

import { socket, reconnectCount } from '@ws/webSocket'
import { notify } from '@utils/notification'
import { useSessionStore } from '@/stores/sessionStore'
import { useFightStore } from '@/stores/fightStore'

import DesktopOnlyGate from '@/components/reusable/DesktopOnlyGate.vue'
import BattleMap from '@/components/fight-page components/BattleMap.vue'
import EnemyBar from '@/components/fight-page components/EnemyBar.vue'
import FightStatsPanel from '@/components/fight-page components/FightStatsPanel.vue'
import DiceRollerModal from '@/components/character-page components/DiceRollerModal.vue'
import DiceLoader from '@/components/reusable/Loaders/DiceLoader.vue'

// Mode is derived from the route: a characterId param means this is the
// player's own view (bound to that one character); its absence means this
// is the admin/GM live view (/admin/:sessionId/fight/:fightId/live).
const route = useRoute()
const router = useRouter()
const sessionId = computed(() => route.params.sessionId)
const characterId = computed(() => route.params.characterId ?? null)
const fightIdParam = computed(() => route.params.fightId ?? null)
const isGM = computed(() => !characterId.value)

const sessionStore = useSessionStore()
const fightStore = useFightStore()

const pickedToken = ref(null)
const selectedEnemyId = ref(null)
const diceModalHidden = ref(true)
// Movement is opt-in: a stray click while just looking at the board (e.g.
// picking an enemy to check its stats) should never accidentally queue up a
// move. Toggling this off also cancels anything mid-pick.
const moveModeActive = ref(false)

// Both steps below race the SAME startup condition: a fresh page load (or a
// reconnect) fires session:connectCharacter/fight:join before the parent
// view's own session:join has finished registering this socket as a room
// member server-side. Each one retries briefly on its own ack rather than
// either hanging forever on a single mistimed attempt (that's what made the
// GM view "freeze" - fight:join used to have no retry at all) or showing a
// scary error for something that resolves itself moments later.
const RETRY_DELAY_MS = 300
const RETRY_LIMIT = 5

function doJoin(attempt = 0) {
    fightStore.joinFight(sessionId.value, isGM.value ? fightIdParam.value : null, (ack) => {
        if (ack?.ok === false && attempt < RETRY_LIMIT) {
            setTimeout(() => doJoin(attempt + 1), RETRY_DELAY_MS)
            return
        }
        if (ack?.ok === false) {
            notify({ message: 'Не вдалося приєднатися до бою. Спробуйте оновити сторінку.', type: 'error' })
        }
    })
}

// CharacterPageView disconnects the character from the session member when
// it unmounts (session:disconnectCharacter) - which happens the moment the
// player navigates here via "Open Fight". Without reconnecting it, the room
// member's userId stays null, so the server never adds this character as a
// fight participant and never recognizes moves as "your own token".
function connectThenJoin(attempt = 0) {
    if (!characterId.value) {
        doJoin()
        return
    }

    socket.emit('session:connectCharacter', sessionId.value, characterId.value, (ack) => {
        if (ack?.ok === false && attempt < RETRY_LIMIT) {
            setTimeout(() => connectThenJoin(attempt + 1), RETRY_DELAY_MS)
            return
        }
        if (ack?.ok === false) {
            notify({ message: 'Не вдалося приєднати персонажа до сесії. Спробуйте оновити сторінку.', type: 'error' })
            return
        }
        doJoin()
    })
}

// character:updateData (used below for self health edits) only notifies the
// owning character's own socket via a plain character:updateDataNotify, not
// the shared session - sessionStore only refreshes on session:updateDataNotify
// (the admin-facing event), so without this, editing your own health here
// would persist server-side but silently never show the new value until an
// unrelated full session refresh happened to occur.
function onCharacterUpdateDataNotify(character) {
    if (!characterId.value || character?.id !== characterId.value) return
    const idx = sessionStore.session.characters.findIndex(c => c.id === character.id)
    if (idx !== -1) sessionStore.session.characters[idx] = character
}

// Enemies have no "owning player" the way a character does - every edit
// (health changes from here, or anything from the enemy editor page) is
// broadcast room-wide, so this just patches whichever entry matches by id.
function onEnemyUpdateDataNotify(enemy) {
    const idx = sessionStore.session.enemies.findIndex(e => e.id === enemy.id)
    if (idx !== -1) sessionStore.session.enemies[idx] = enemy
}

onMounted(() => {
    socket.on('character:updateDataNotify', onCharacterUpdateDataNotify)
    socket.on('enemy:updateDataNotify', onEnemyUpdateDataNotify)
    connectThenJoin()
})

onBeforeUnmount(() => {
    socket.off('character:updateDataNotify', onCharacterUpdateDataNotify)
    socket.off('enemy:updateDataNotify', onEnemyUpdateDataNotify)
    fightStore.leaveFight()
    if (characterId.value) socket.emit('session:disconnectCharacter', sessionId.value)
})

// A dropped connection (phone screen lock, flaky wifi) rejoins the session
// room automatically elsewhere (AdminGenericView/SessionGenericView), but
// that only restores room membership, not the connected-character link, and
// the fight subscription is separate too - both need their own re-join or
// the map silently stops updating / loses "move my own token" permission.
watch(reconnectCount, connectThenJoin)

const fight = computed(() => fightStore.fight)

const myCharacter = computed(() => {
    if (!characterId.value) return null
    return sessionStore.session.characters.find(c => c.id === characterId.value) ?? null
})

// An enemy's own data (name/image/health/stats/perks/notes) lives on its own
// shared document now, not embedded in the fight - fight.enemies only has
// {enemy: id, position}, so the full detail is resolved the same way a
// participant's character is: by id, from the session's own enemies list.
const selectedEnemy = computed(() => {
    if (!fight.value) return null
    return sessionStore.session.enemies.find(e => e.id === selectedEnemyId.value) ?? null
})

// Admin can reposition anything on the board; a player can only reposition
// their own connected character token - and only while movement mode is on.
function canMoveToken(token) {
    if (!moveModeActive.value) return false
    if (isGM.value) return true
    return token.type === 'character' && token.id === characterId.value
}

function toggleMoveMode() {
    moveModeActive.value = !moveModeActive.value
    if (!moveModeActive.value) pickedToken.value = null
}

function onPickToken(token) {
    pickedToken.value = (pickedToken.value?.type === token.type && pickedToken.value?.id === token.id)
        ? null
        : token
}

function onMoveToTile(tileId) {
    if (!pickedToken.value || !fight.value) return
    fightStore.move(sessionId.value, fight.value.id, pickedToken.value.type, pickedToken.value.id, tileId)
    pickedToken.value = null
}

// Same targeting rule as moving a token - admin can adjust it on anyone, a
// player only on their own connected character. EnemyBar already gates the
// controls accordingly; the server enforces it too.
function onSetStatus(targetType, targetId, statusName, delta) {
    if (!fight.value) return
    fightStore.setStatus(sessionId.value, fight.value.id, targetType, targetId, statusName, delta)
}

// An enemy's health lives on its own document now, not on the fight - this
// goes through the same enemy:updateData path the enemy editor page uses,
// not fightStore.adminUpdate (which only ever touches the fight doc itself).
function onUpdateEnemyHealth({ healthId, value }) {
    if (!selectedEnemy.value) return

    const health = selectedEnemy.value.health.map(h => h.id === healthId ? { ...h, value } : h)

    socket.emit('enemy:updateData', {
        id: selectedEnemy.value.id,
        ops: [{ op: 'replace', path: '/health', value: health }],
        message: null
    })
}

// A character's health lives on the Character document, not the Fight
// document - this goes through the same character:updateData path the
// regular character page uses, completely separate from fightStore.adminUpdate.
function onUpdateCharacterHealth({ healthId, value }) {
    if (!myCharacter.value) return

    const health = myCharacter.value.health.map(h => h.id === healthId
        ? { ...h, value: Math.max(h.min ?? 0, Math.min(h.max, value)) }
        : h)

    socket.emit('character:updateData', {
        id: myCharacter.value.id,
        ops: [{ op: 'replace', path: '/health', value: health }],
        message: null
    })
}

function goBack() {
    router.back()
}
</script>

<template>
    <DesktopOnlyGate>
        <div class="min-h-screen bg-brand-page flex flex-col">

            <div v-if="fightStore.isLoading" class="flex-1 flex items-center justify-center">
                <DiceLoader />
            </div>

            <div v-else-if="!fight" class="flex-1 flex items-center justify-center text-brand-text font-gothic text-xl">
                Активного бою немає
            </div>

            <template v-else>
                <div class="flex-1 min-h-0 flex gap-2 p-2">

                    <div class="flex-1 min-w-0 flex flex-col gap-2">
                        <div class="flex-1 min-h-0">
                            <BattleMap :fight="fight" :characters="sessionStore.session.characters"
                                :enemies="sessionStore.session.enemies"
                                :fightStatuses="sessionStore.session.fightStatuses" :pickedToken="pickedToken"
                                :canMoveToken="canMoveToken" :myCharacterId="characterId" @pick-token="onPickToken"
                                @move-to-tile="onMoveToTile" />
                        </div>

                        <div class="h-56 shrink-0">
                            <FightStatsPanel :isAdmin="isGM" :selectedEnemy="selectedEnemy" :character="myCharacter"
                                :perks="sessionStore.session.perks" :entities="sessionStore.session.entities"
                                @update-enemy-health="onUpdateEnemyHealth"
                                @update-character-health="onUpdateCharacterHealth" />
                        </div>
                    </div>

                    <div class="w-64 shrink-0 flex flex-col gap-2">
                        <div class="flex-1 min-h-0">
                            <EnemyBar :enemies="fight.enemies" :participants="fight.participants"
                                :allEnemies="sessionStore.session.enemies"
                                :allCharacters="sessionStore.session.characters"
                                :fightStatuses="sessionStore.session.fightStatuses" :myCharacterId="characterId"
                                :isAdmin="isGM" :selectedEnemyId="selectedEnemyId" @select="selectedEnemyId = $event"
                                @set-status="onSetStatus">
                                <template #actions>
                                    <button @click="goBack"
                                        class="flex items-center gap-1 px-3 h-10 rounded-lg bg-brand-surface text-brand-text md:hover:cursor-pointer">
                                        <ArrowLeftIcon class="w-5 h-5" />
                                        <span class="text-sm">Назад</span>
                                    </button>

                                    <button @click="toggleMoveMode"
                                        :class="moveModeActive ? 'bg-state-success text-state-text-white' : 'bg-brand-surface text-brand-text'"
                                        class="flex items-center gap-1 px-3 h-10 rounded-lg md:hover:cursor-pointer">
                                        
                                        <span class="text-sm">{{ moveModeActive ? 'Рух: увімкнено' : 'Рух: вимкнено'
                                            }}</span>
                                    </button>
                                </template>
                            </EnemyBar>
                        </div>

                        <button @click="diceModalHidden = false"
                            class="h-28 shrink-0 flex flex-col items-center justify-center gap-1 rounded-xl border-2 border-brand-surface bg-brand-base text-brand-text font-gothic md:hover:bg-brand-surface md:hover:cursor-pointer">
                            <span class="text-3xl">🎲</span>
                            <span class="text-sm">Кинути кубик</span>
                        </button>
                    </div>

                </div>
            </template>

            <DiceRollerModal v-if="!diceModalHidden" @close="diceModalHidden = true" />
        </div>
    </DesktopOnlyGate>
</template>
