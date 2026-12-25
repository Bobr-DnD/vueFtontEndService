<script setup>
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeftIcon, HandRaisedIcon } from '@heroicons/vue/24/solid'

import { socket, reconnectCount } from '@ws/webSocket'
import { notify } from '@utils/notification'
import { useSessionStore } from '@/stores/sessionStore'
import { useFightStore } from '@/stores/fightStore'
import { useGameStore } from '@/stores/gameStore'

import DesktopOnlyGate from '@/components/reusable/DesktopOnlyGate.vue'
import BattleMap from '@/components/fight-page components/BattleMap.vue'
import EnemyBar from '@/components/fight-page components/EnemyBar.vue'
import FightStatsPanel from '@/components/fight-page components/FightStatsPanel.vue'
import DiceRollerModal from '@/components/character-page components/DiceRollerModal.vue'
import DiceLoader from '@/components/reusable/Loaders/DiceLoader.vue'
import BackendOffline from '@/components/reusable/BackendOffline.vue'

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
const gameStore = useGameStore()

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

// Neither retry chain below was ever cancelled on unmount - a retry
// scheduled on one visit to this view could still fire after the player
// navigated away and (possibly) back, racing its own stale attempt against a
// freshly-mounted instance's. One "is this instance still active" flag
// guards both: a pending setTimeout checks it before scheduling the next
// attempt, and an ack that arrives just after unmount is simply ignored
// instead of acting on stale route params or popping an error toast for a
// view that's no longer showing.
let isActive = true

function doJoin(attempt = 0) {
    if (!isActive) return
    fightStore.joinFight(sessionId.value, isGM.value ? fightIdParam.value : null, (ack) => {
        if (!isActive) return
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
    if (!isActive) return
    if (!characterId.value) {
        doJoin()
        return
    }

    socket.emit('session:connectCharacter', sessionId.value, characterId.value, (ack) => {
        if (!isActive) return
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

// sessionStore itself now keeps session.characters in sync with every
// character:updateDataNotify (self health/XP edits made here included), so
// this view doesn't need its own copy of that sync anymore.
onMounted(() => {
    connectThenJoin()
})

onBeforeUnmount(() => {
    isActive = false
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

// An enemy is a full, independent copy embedded directly on the fight - the
// full detail is just that entry itself, not something resolved elsewhere.
const selectedEnemy = computed(() => {
    if (!fight.value) return null
    return fight.value.enemies.find(e => e.id === selectedEnemyId.value) ?? null
})

// Admin can reposition anything on the board; a player can only reposition
// their own connected character token. Eligibility no longer depends on
// movement mode being on first - clicking an eligible token picks it (and
// turns movement mode on as a side effect) in one step.
function canMoveToken(token) {
    if (isGM.value) return true
    return token.type === 'character' && token.id === characterId.value
}

// Manual on/off, kept for cancelling an in-progress pick (or just previewing
// the movement-point dots) without having to click the token again.
function toggleMoveMode() {
    moveModeActive.value = !moveModeActive.value
    if (!moveModeActive.value) pickedToken.value = null
}

// Clicking an eligible token either picks it (arming movement mode) or, if
// it's already picked, cancels the pick (disarming it again) - the button
// above just mirrors/can force this same state, it's not a prerequisite.
// Picking an enemy also selects it in EnemyBar/FightStatsPanel (admin's stats
// panel only ever shows an enemy, never a character) - so picking a character
// instead just clears that selection, and re-clicking the already-picked
// enemy deselects it from the stats panel too, not just movement.
function onPickToken(token) {
    const isSamePick = pickedToken.value?.type === token.type && pickedToken.value?.id === token.id

    if (isSamePick) {
        pickedToken.value = null
        moveModeActive.value = false
        if (token.type === 'enemy') selectedEnemyId.value = null
    } else {
        pickedToken.value = token
        moveModeActive.value = true
        selectedEnemyId.value = token.type === 'enemy' ? token.id : null
    }
}

// EnemyBar's own card click toggles selection the same way the map pick
// does (clicking the already-selected one clears it) - mirrored here so
// deselecting from the panel also cancels an in-progress move on that same
// enemy, instead of leaving it armed with no visible selection anymore.
function onSelectEnemy(id) {
    selectedEnemyId.value = id
    if (!id && pickedToken.value?.type === 'enemy') {
        pickedToken.value = null
        moveModeActive.value = false
    }
}

function onMoveToTile(tileId) {
    if (!pickedToken.value || !fight.value) return
    fightStore.move(sessionId.value, fight.value.id, pickedToken.value.type, pickedToken.value.id, tileId)
    pickedToken.value = null
    moveModeActive.value = false
}

// Same targeting rule as moving a token - admin can adjust it on anyone, a
// player only on their own connected character. EnemyBar already gates the
// controls accordingly; the server enforces it too.
function onSetStatus(targetType, targetId, statusName, delta) {
    if (!fight.value) return
    fightStore.setStatus(sessionId.value, fight.value.id, targetType, targetId, statusName, delta)
}

// An enemy's health lives on this fight's own embedded copy - replace the
// whole /enemies array (same pattern as every other admin-only fight edit),
// editing just the one entry so it never touches the shared Enemy catalog
// or any other fight.
function onUpdateEnemyHealth({ healthId, value }) {
    if (!selectedEnemy.value || !fight.value) return

    const enemies = fight.value.enemies.map(e => e.id !== selectedEnemy.value.id ? e : {
        ...e,
        health: e.health.map(h => h.id === healthId ? { ...h, value } : h)
    })

    fightStore.adminUpdate(sessionId.value, fight.value.id, [{ op: 'replace', path: '/enemies', value: enemies }])
}

// Admin-only, mid-fight removal - same /enemies replace as every other
// admin-only fight edit above. Clears any selection/pick pointing at the
// enemy being removed so the stats panel doesn't keep showing a deleted entry.
function onDeleteEnemy() {
    if (!selectedEnemy.value || !fight.value) return

    const deletedId = selectedEnemy.value.id
    const enemies = fight.value.enemies.filter(e => e.id !== deletedId)

    fightStore.adminUpdate(sessionId.value, fight.value.id, [{ op: 'replace', path: '/enemies', value: enemies }])

    selectedEnemyId.value = null
    if (pickedToken.value?.type === 'enemy' && pickedToken.value?.id === deletedId) {
        pickedToken.value = null
        moveModeActive.value = false
    }
}

// Shared ack+timeout safety net for the two direct character:updateData
// writes below (self health edits, self experience gain) - this view has no
// debounced pendingFields queue like CharacterPageView, so each write goes
// straight to the server and needs its own failure/timeout signal.
// `onSettled` (optional) fires once, on either outcome - used by
// onGainExperience to clear its own in-flight guard.
function emitCharacterUpdate(ops, onSettled) {
    if (!myCharacter.value) return

    let settled = false
    const timeoutId = setTimeout(() => {
        if (settled) return
        settled = true
        notify({ message: 'Сервер не відповідає. Спробуйте ще раз.', type: 'error' })
        onSettled?.()
    }, 8000)

    socket.emit('character:updateData', {
        id: myCharacter.value.id,
        ops,
        message: null
    }, (ack) => {
        if (settled) return
        settled = true
        clearTimeout(timeoutId)
        if (ack?.ok === false) {
            notify({ message: 'Не вдалося зберегти зміни. Спробуйте ще раз.', type: 'error' })
        }
        onSettled?.()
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

    emitCharacterUpdate([{ op: 'replace', path: '/health', value: health }])
}

// Same level-up rule as CharacterPageView's own addExperience - duplicated
// rather than imported since that one is wired into its own pendingFields
// debounce queue, which this view intentionally doesn't have.
// experienceUpdating guards against a fast double-click: without it, each
// click recomputes "+1" from whatever sessionStore.session.characters
// currently holds, which doesn't reflect the first click's write until its
// own round trip completes - two clicks before that would both send the
// same value, silently losing one of them.
const experienceUpdating = ref(false)

function onGainExperience() {
    if (!myCharacter.value || experienceUpdating.value) return

    const experience = myCharacter.value.experience + 1
    const ops = [{ op: 'replace', path: '/experience', value: experience }]

    if (experience >= myCharacter.value.experienceToLevelUp) {
        ops[0].value = 0
        ops.push(
            { op: 'replace', path: '/perkPoints', value: myCharacter.value.perkPoints + 1 },
            { op: 'replace', path: '/level', value: myCharacter.value.level + 1 }
        )
    }

    experienceUpdating.value = true
    emitCharacterUpdate(ops, () => { experienceUpdating.value = false })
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
                                :fightStatuses="sessionStore.session.fightStatuses" :pickedToken="pickedToken"
                                :canMoveToken="canMoveToken" :movementEnabled="moveModeActive"
                                :myCharacterId="characterId" :selectedEnemyId="selectedEnemyId"
                                @pick-token="onPickToken" @move-to-tile="onMoveToTile" />
                        </div>

                        <div class="h-56 shrink-0">
                            <FightStatsPanel :isAdmin="isGM" :selectedEnemy="selectedEnemy" :character="myCharacter"
                                :perks="sessionStore.session.perks" :entities="sessionStore.session.entities"
                                :experienceUpdating="experienceUpdating" @update-enemy-health="onUpdateEnemyHealth"
                                @update-character-health="onUpdateCharacterHealth"
                                @gain-experience="onGainExperience" @delete-enemy="onDeleteEnemy" />
                        </div>
                    </div>

                    <div class="w-64 shrink-0 flex flex-col gap-2">
                        <div class="flex-1 min-h-0">
                            <EnemyBar :enemies="fight.enemies" :participants="fight.participants"
                                :allCharacters="sessionStore.session.characters"
                                :fightStatuses="sessionStore.session.fightStatuses" :myCharacterId="characterId"
                                :isAdmin="isGM" :selectedEnemyId="selectedEnemyId" @select="onSelectEnemy"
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

            <Transition name="offline-fade">
                <div v-if="gameStore.isBackendOffline"
                    class="fixed inset-0 z-50 flex items-center justify-center bg-brand-base/50">
                    <BackendOffline class="w-[90vw] lg:w-[650px]" />
                </div>
            </Transition>
        </div>
    </DesktopOnlyGate>
</template>

<style scoped>
.offline-fade-enter-active,
.offline-fade-leave-active {
    transition: opacity 0.2s ease;
}

.offline-fade-enter-from,
.offline-fade-leave-to {
    opacity: 0;
}
</style>
