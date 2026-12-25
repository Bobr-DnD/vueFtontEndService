<script setup>
import { reactive, ref, onBeforeUnmount, watch, toRaw, computed } from 'vue';
import { useRoute } from 'vue-router';
import { ChartBarIcon, SparklesIcon, BanknotesIcon, Square3Stack3DIcon, UserGroupIcon } from '@heroicons/vue/24/solid'

import { checkObjectFieldExisting } from '/utils/entityHelper'
import { toNewCharacterObject } from '/utils/objects.dto';
import { notify, notifySyncSuccess } from '/utils/notification';
import { socket, connected } from '@ws/webSocket';
import { useSessionStore } from '@/stores/sessionStore';
import { useGameStore } from '@/stores/gameStore';
import { useFightStore } from '@/stores/fightStore';
import { useRouter } from 'vue-router';

import SessionViewNavigtaion from '@/components/navigations/SessionViewNavigtaion.vue';
import PerkTable from '@/components/character-page components/PerkTable.vue';
import EntityTable from '@/components/character-page components/EntityTable.vue';
import EffectsTable from '@/components/character-page components/EffectsTable.vue';
import CustomFieldTile from '@/components/reusable/CustomFieldTile.vue';
import characterCardSmall from '@/components/character-page components/CharacterViewCard.vue';
import Experience from '@/components/character-page components/Experience.vue';
import CurrencyTable from '@/components/character-page components/CurrencyTable.vue';
import HideButton from '@/components/reusable/Buttons/HideButton.vue';
import CloseButtonBackground from '@/components/reusable/Buttons/CloseButtonBackground.vue';
import AprroveButtonWithText from '@/components/reusable/Buttons/AprroveButtonWithText.vue';
import CustomFieldsEditor from '@/components/reusable/CustomFieldsEditor.vue';
import TextAreaEditor from '@/components/reusable/TextAreaEditor.vue';
import BackendOffline from '@/components/reusable/BackendOffline.vue';
import HorizontalNumberPicker from '@/components/reusable/HorizontalNumberPicker.vue';
import ProgressiveBar from '@/components/reusable/ProgressiveBar.vue';
import DiceLoader from '@/components/reusable/Loaders/DiceLoader.vue';
import { CursorArrowRippleIcon } from '@heroicons/vue/24/outline';
import LoadoutsPanel from '@/components/character-page components/LoadoutsPanel.vue';
import DiceRollerModal from '@/components/character-page components/DiceRollerModal.vue';
import SideSladierSessionStatus from '@/components/reusable/SideSladierSessionStatus.vue';

const state = reactive({
    character: {},
    characterIsUpdating: false,
})

const route = useRoute()
const characterId = computed(() => route.params.characterId)
const sessionId = computed(() => route.params.sessionId)
const sessionStore = useSessionStore()
const gameStore = useGameStore()
const fightStore = useFightStore()
const router = useRouter()

fightStore.checkActiveFight()

function openFight() {
    router.push(`/session/${sessionId.value}/character/${characterId.value}/fight`)
}

const effects_hidden = computed({
    get: () => gameStore.effects_hidden[characterId.value],
    set: (val) => { gameStore.effects_hidden[characterId.value] = val }
})
const currency_hidden = computed({
    get: () => gameStore.currency_hidden[characterId.value],
    set: (val) => { gameStore.currency_hidden[characterId.value] = val }
})
const custom_hidden = computed({
    get: () => gameStore.custom_hidden[characterId.value],
    set: (val) => { gameStore.custom_hidden[characterId.value] = val }
})
const custom_modal_hidden = computed({
    get: () => gameStore.custom_modal_hidden[characterId.value],
    set: (val) => { gameStore.custom_modal_hidden[characterId.value] = val }
})
const shared_hidden = computed({
    get: () => gameStore.shared_hidden[characterId.value],
    set: (val) => { gameStore.shared_hidden[characterId.value] = val }
})
const loadouts_hidden = computed({
    get: () => gameStore.loadouts_hidden[characterId.value],
    set: (val) => { gameStore.loadouts_hidden[characterId.value] = val }
})
const openHealthIds = computed(() => gameStore.openHealthIds[characterId.value])
const dice_modal_hidden = ref(true)

watch(
    () => sessionStore.isLoading,
    (isLoading) => {
        if (isLoading) return
        init()
    },
    { immediate: true }
)

function init() {
    state.character = toNewCharacterObject(structuredClone(toRaw(sessionStore.session.characters.find(el => el.id === characterId.value))))
    socket.emit('session:connectCharacter', sessionId.value, characterId.value)
}

watch(
    () => sessionStore.session,
    (newSession) => {
        if (sessionStore.isLoading || !newSession) return
        const updated = newSession.characters.find(el => el.id === characterId.value)
        if (updated) state.character = toNewCharacterObject(structuredClone(toRaw(updated)))
    }
)

onBeforeUnmount(() => {
    socket.emit('session:disconnectCharacter', sessionId.value)
    // Must pass the handler reference - socket.off(event) with no second
    // argument removes EVERY listener for that event on the shared socket,
    // not just this component's own (same footgun as EventEmitter.removeAllListeners).
    // That used to also wipe out sessionStore's own character:updateDataNotify
    // listener (registered once, for the whole session's lifetime) the first
    // time this view ever unmounted, silently breaking character sync
    // everywhere else (e.g. FightPageView) until a full page reload.
    socket.off('session:join', onSessionJoin)
    socket.off('character:updateDataNotify', onCharacterUpdateDataNotify)
})

function onSessionJoin(session) {
    if (session?.members?.some(member => member[0] === socket.id)) return
    socket.emit('session:connectCharacter', sessionId.value, characterId.value)
}

socket.on('session:join', onSessionJoin)

let pendingFields = new Set()
let pendingMessages = []

function onCharacterUpdateDataNotify(character) {
    state.characterIsUpdating = false

    if (pendingFields.size > 0) {
        flushUpdate()
        return
    }

    state.character = toNewCharacterObject(character)
    notifySyncSuccess()
}

socket.on('character:updateDataNotify', onCharacterUpdateDataNotify)

// A dropped/failed/never-acked write used to leave characterIsUpdating stuck
// true forever (every future edit silently no-opping) since the only thing
// that ever reset it was a successful character:updateDataNotify. The ack
// callback plus this timeout are the safety net: either one resets the flag
// and, on failure, tells the player to retry instead of leaving them
// clicking into what looks like a frozen sheet.
const ACK_TIMEOUT_MS = 8000

function flushUpdate() {
    if (state.characterIsUpdating || pendingFields.size === 0) return

    const ops = [...pendingFields].map(field => ({ op: 'replace', path: `/${field}`, value: state.character[field] }))
    const message = pendingMessages.join('; ') || null
    pendingFields.clear()
    pendingMessages = []

    state.characterIsUpdating = true

    let settled = false
    const timeoutId = setTimeout(() => {
        if (settled) return
        settled = true
        state.characterIsUpdating = false
        notify({ message: 'Сервер не відповідає. Спробуйте ще раз.', type: 'error' })
    }, ACK_TIMEOUT_MS)

    socket.emit('character:updateData', { id: state.character.id, ops, message }, (ack) => {
        if (settled) return
        settled = true
        clearTimeout(timeoutId)
        state.characterIsUpdating = false
        if (ack?.ok === false) {
            notify({ message: 'Не вдалося зберегти зміни. Спробуйте ще раз.', type: 'error' })
        }
    })
}

// `message` is what shows up in the WS logs - the caller already knows exactly
// what the player just did, so it builds the human-readable text itself instead
// of the server guessing it from a before/after diff.
function queueUpdate(fields, message) {
    fields.forEach(field => pendingFields.add(field))
    if (message) pendingMessages.push(message)
    flushUpdate()
}

// character functions

function addExperience() {
    state.character.experience++;
    const fields = ['experience']
    let message = 'Персонаж отримав досвід (+1)'
    if (state.character.experience >= state.character.experienceToLevelUp) {
        state.character.experience = 0;
        state.character.perkPoints++;
        state.character.level++;
        fields.push('perkPoints', 'level')
        message = `Персонаж досяг ${state.character.level} рівня`
    }
    queueUpdate(fields, message)
}

function updateHealthFields(value, title) {
    const item = state.character.health.find(h => h.name === title)
    if (item) {
        item.value += value
    }
    gameStore.openHealthIds[characterId.value].delete(item.id)
    queueUpdate(['health'], `"${title}": ${value > 0 ? '+' : ''}${value} (тепер ${item?.value})`)
}

function updateCurrency(fields) {
    state.character.currency = fields
    queueUpdate(['currency'], 'Оновлено валюту')
}

function addCustomField(object) {
    state.character.customFields.push(object)
    custom_modal_hidden.value = true
    queueUpdate(['customFields'], `Додано поле "${object.name}"`)
}

function updateCustomFields(fields) {
    state.character.customFields = fields
    queueUpdate(['customFields'], 'Оновлено додаткові поля')
}

// Shared fields live on the Session, not the Character - only admin can
// create one (via the session editor), but every player can edit an
// existing one's value, visible to everyone immediately, so this commits
// straight away instead of going through the character-only
// queueUpdate/character:updateData path above.
function updateSharedFields(fields) {
    sessionStore.session.sharedFields = fields
    socket.emit('session:updateSharedFields', {
        sessionId: sessionId.value,
        ops: [{ op: 'replace', path: '/sharedFields', value: fields }],
        message: 'Оновлено спільні ресурси'
    })
}

function addPerk(message) {

    if (state.character.perkPoints > 0) state.character.perkPoints--;
    queueUpdate(['perks'], message)
}

function syncLoadouts() {
    queueUpdate(['loadouts'], 'Оновлено профілі спорядження')
}

function syncEntities(message) {
    queueUpdate(['entities'], message)
}

function updateCharacterNotes(field, value) {
    state.character[field] = value;
    queueUpdate([field], field === 'playerNotes' ? 'Оновлено нотатки гравця' : 'Оновлено нотатки адміна')
}

function togglePicker(healthId) {
    gameStore.toggleHealthId(characterId.value, healthId)
}

</script>

<template>
    <SessionViewNavigtaion v-if="!sessionStore.isLoading" />

    <!-- A fixed-position overlay, kept out of the loader/content v-if-v-else
     pair below on purpose: v-else always binds to the nearest preceding
     v-if, so having this element's own v-if sit between them silently
     re-targets that v-else onto this condition instead of the loader's,
     which made the entire page content stop rendering once loading finished. -->
    <SideSladierSessionStatus v-if="!sessionStore.isLoading" :status="connected"
        :charactersIds="sessionStore.charactersIds" :charactersOnlineIds="sessionStore.charactersOnlineIds"
        :characters="sessionStore.session?.characters ?? []" class="fixed inset-0 top-16 pointer-events-none" @click.stop />

    <div v-if="sessionStore.isLoading" class="w-full h-full text-center py-6 flex flex-col gap-10 justify-center items-center">
        <DiceLoader />
    </div>

    <div v-else class="relative">
        <div class="grid grid-cols-1 lg:grid-cols-[25%_75%]">

        <section class="p-2 lg:p-4 space-y-2">

            <characterCardSmall :name="state.character.name" :characteristics="state.character.characteristics"
                :effects="state.character.effects" :gender="state.character.gender" :class="state.character.class"
                :race="state.character.race" :image="state.character.image" />

            <Experience :exp="state.character.experience" :expMax="state.character.experienceToLevelUp"
                :perkPoints="state.character.perkPoints" :level="state.character.level" :callback="addExperience"
                :class="state.characterIsUpdating && 'pointer-events-none'" />

            <button @click="dice_modal_hidden = false" class="w-full h-12 p-2 rounded-lg border-2 border-brand-base bg-brand-subtle 
                text-brand-ink text-xl font-semibold tracking-wide md:hover:bg-brand-accent md:hover:text-brand-text active:bg-brand-accent-hover">
                    🎲 Кинути кубик</button>

            <AprroveButtonWithText v-if="fightStore.activeFightInfo" :text="`⚔ Відкрити бій: ${fightStore.activeFightInfo.name}`"
                class="w-full h-12 flex justify-center items-center" @click="openFight" />

            <TextAreaEditor class="lg:grid hidden" fieldName="playerNotes" name="Записки гравця"
                :value="state.character.playerNotes" :callback="updateCharacterNotes" />
        </section>

        <section class="p-2 lg:p-4 space-y-2">

            <section class="grid grid-cols-1 lg:grid-cols-2 gap-2 items-start">

                <div v-for="h in state.character.health" :key="h.id">

                    <div class=" p-1 grow cursor-pointer relative">
                        <CursorArrowRippleIcon class="w-5 h-5 absolute top-2 right-2 text-brand-accent" />
                        <ProgressiveBar @click="togglePicker(h.id)" :value="h.value" :valueMax="h.max" :text="h.name"
                            :colors="h.colors" />
                    </div>

                    <Transition name="slide">
                        <div v-if="openHealthIds.has(h.id)">
                            <HorizontalNumberPicker :value="h.value" :min="-h.value" :max="h.max - h.value"
                                :colors="h.colors" :callback="updateHealthFields" :title="h.name" />
                        </div>
                    </Transition>

                </div>

            </section>

            <section class="grid grid-cols-1 lg:grid-cols-2 gap-2">

                <div class="flex flex-col gap-2 lg:col-span-full">
                    <HideButton class="w-full" textShow="Показати додаткові характеристики"
                        textHide="Приховати додаткові характеристики" :hidden="custom_hidden" :mainIcon="ChartBarIcon"
                        @click="custom_hidden = !custom_hidden" />

                    <div class="grid transition-all duration-300 ease-in-out"
                        :style="{ gridTemplateRows: custom_hidden ? '0fr' : '1fr' }">
                        <div class="overflow-hidden flex flex-col lg:grid lg:grid-cols-2  gap-2">
                            <CustomFieldTile :fields="state.character.customFields"
                                @update:fields="updateCustomFields" />

                            <AprroveButtonWithText @click="custom_modal_hidden = !custom_modal_hidden" text="Створити нове поле" class="col-span-full mt-2 mx-auto px-4 text-xl" />
                        </div>
                    </div>

                    <div @click="custom_modal_hidden = true" v-if="!custom_modal_hidden && !custom_hidden"
                        class="fixed inset-0 flex items-center justify-center z-50 bg-brand-base/50 md:hover:cursor-pointer">

                        <div @click.stop
                            class="max-w-[480px] w-full mx-2 p-2 grid grid-cols-1 gap-2 rounded-xl bg-brand-base relative">
                            <div>
                                <CloseButtonBackground @click="custom_modal_hidden = true" />
                            </div>

                            <CustomFieldsEditor class="hover:cursor-default" :name="'CustomFields_'"
                                :callback="addCustomField" />
                        </div>
                    </div>
                </div>

                <div v-if="checkObjectFieldExisting(sessionStore.session.sharedFields)"
                    class="flex flex-col gap-2 lg:col-span-full">
                    <HideButton class="w-full" textShow="Показати спільні ресурси"
                        textHide="Приховати спільні ресурси" :hidden="shared_hidden" :mainIcon="UserGroupIcon"
                        @click="shared_hidden = !shared_hidden" />

                    <div class="grid transition-all duration-300 ease-in-out"
                        :style="{ gridTemplateRows: shared_hidden ? '0fr' : '1fr' }">
                        <div class="overflow-hidden flex flex-col lg:grid lg:grid-cols-2  gap-2">
                            <CustomFieldTile :fields="sessionStore.session.sharedFields" :removable="false"
                                @update:fields="updateSharedFields" />
                        </div>
                    </div>
                </div>

                <div v-if="checkObjectFieldExisting(state.character?.effects)" class="flex flex-col gap-2">
                    <HideButton class="w-full" textShow="Показати ефекти" textHide="Приховати ефекти"
                        :hidden="effects_hidden" :mainIcon="SparklesIcon" @click="effects_hidden = !effects_hidden" />

                    <div class="grid transition-all duration-300 ease-in-out"
                        :style="{ gridTemplateRows: effects_hidden ? '0fr' : '1fr' }">
                        <div class="overflow-hidden">
                            <EffectsTable :effects="state.character.effects" />
                        </div>
                    </div>

                </div>

                <div v-if="checkObjectFieldExisting(state.character?.currency)" class="flex flex-col gap-2">
                    <HideButton class="w-full" textShow="Показати баланс" textHide="Приховати баланс"
                        :hidden="currency_hidden" :mainIcon="BanknotesIcon"
                        @click="currency_hidden = !currency_hidden" />

                    <div class="grid transition-all duration-300 ease-in-out"
                        :style="{ gridTemplateRows: currency_hidden ? '0fr' : '1fr' }">
                        <div class="overflow-hidden">
                            <CurrencyTable :currency_array="state.character.currency" :callback="updateCurrency" />
                        </div>
                    </div>

                </div>

            </section>

            <section>
                <div class="flex flex-col gap-2">
                    <HideButton class="w-full" textShow="Показати профілі" textHide="Приховати профілі"
                        :hidden="loadouts_hidden" :mainIcon="Square3Stack3DIcon"
                        @click="loadouts_hidden = !loadouts_hidden" />

                    <div class="grid transition-all duration-300 ease-in-out"
                        :style="{ gridTemplateRows: loadouts_hidden ? '0fr' : '1fr' }">
                        <div class="overflow-hidden">
                            <LoadoutsPanel v-model:loadouts="state.character.loadouts"
                                :entities="state.character.entities" :perks="state.character.perks"
                                :entityTypes="sessionStore.session.entityTypes"
                                :loadoutLimits="sessionStore.session.loadoutsLimit" :callback="syncLoadouts" />
                        </div>
                    </div>
                </div>
            </section>

            <section class="grid grid-cols-1 lg:grid-cols-2 gap-2 items-start">
                <PerkTable :session_perks="sessionStore.session.perks" :character_perks="state.character.perks"
                    :characterId="characterId" :perkPoints="1" :callback="addPerk" />

                <EntityTable :character_entities="state.character.entities"
                    :session_entities="sessionStore.session.entities" :types="sessionStore.session.entityTypes"
                    :callback="syncEntities" />
            </section>

            <section>
                <TextAreaEditor class="lg:hidden" fieldName="playerNotes" name="Записки гравця"
                    :value="state.character.playerNotes" :callback="updateCharacterNotes" />
            </section>

        </section>
    </div>

    <DiceRollerModal v-if="!dice_modal_hidden" @close="dice_modal_hidden = true" />

    <Transition name="offline-fade">
        <div v-if="gameStore.isBackendOffline"
            class="fixed inset-0 z-50 flex items-center justify-center bg-brand-base/50">
            <BackendOffline class="w-[90vw] lg:w-[650px]" />
        </div>
    </Transition>
    </div>

</template>

<style scoped>
.slide-enter-active {
    transition: all 0.3s ease-out;
}

.slide-leave-active {
    transition: all 0.2s ease-in;
}

.slide-enter-from {
    opacity: 0;
    max-height: 0;
    transform: translateY(-10px);
}

.slide-enter-to {
    opacity: 1;
    max-height: 500px;
    transform: translateY(0);
}

.slide-leave-from {
    opacity: 1;
    max-height: 500px;
}

.slide-leave-to {
    opacity: 0;
    max-height: 0;
    transform: translateY(-10px);
}

.offline-fade-enter-active,
.offline-fade-leave-active {
    transition: opacity 0.2s ease;
}

.offline-fade-enter-from,
.offline-fade-leave-to {
    opacity: 0;
}
</style>