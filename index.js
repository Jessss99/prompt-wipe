import { promptManager } from '../../../openai.js';
import { callGenericPopup, POPUP_TYPE } from '../../../popup.js';

const html = `
<div id="prompt_wipe_settings">
    <div class="inline-drawer">
        <div class="inline-drawer-toggle inline-drawer-header">
            <b>Prompt Wipe</b>
            <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
        </div>
        <div class="inline-drawer-content">
            <div class="pw-buttons">
                <div id="pw_refresh" class="menu_button"><i class="fa-solid fa-rotate"></i> 목록 새로고침</div>
                <div id="pw_all" class="menu_button">전체</div>
                <div id="pw_enabled" class="menu_button">켜진 것만</div>
                <div id="pw_none" class="menu_button">해제</div>
            </div>
            <div id="pw_list" class="pw-list"></div>
            <label class="checkbox_label pw-row">
                <input id="pw_backup" type="checkbox" checked>
                <span>실행 전 백업(JSON) 다운로드</span>
            </label>
            <div class="pw-buttons">
                <div id="pw_clear" class="menu_button pw-danger">
                    <i class="fa-solid fa-eraser"></i> 선택한 항목 내용 비우기
                </div>
            </div>
            <div class="pw-hint">
                토글 자체는 그대로 두고 안의 텍스트만 지워.<br>
                프리셋 파일에 반영하려면 끝나고 프리셋 저장(업데이트) 눌러줘.
            </div>
        </div>
    </div>
</div>`;

function getManager() {
    if (!promptManager || !promptManager.serviceSettings || !Array.isArray(promptManager.serviceSettings.prompts)) {
        toastr.error('프롬프트 매니저를 못 찾았어요. Chat Completion API에서만 동작해요.');
        return null;
    }
    return promptManager;
}

function getEnabledMap(m) {
    const order = m.getPromptOrderForCharacter(m.activeCharacter) || [];
    return new Map(order.map(e => [e.identifier, !!e.enabled]));
}

function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function renderList() {
    const $list = $('#pw_list');
    const m = promptManager;
    if (!m || !m.serviceSettings || !Array.isArray(m.serviceSettings.prompts)) {
        $list.html('<div class="pw-hint">Chat Completion API에서만 목록이 보여요.</div>');
        return;
    }

    const enabled = getEnabledMap(m);
    const order = (m.getPromptOrderForCharacter(m.activeCharacter) || []).map(e => e.identifier);
    const prompts = m.serviceSettings.prompts.filter(p => !p.marker);
    // 프롬프트 매니저에 보이는 순서대로, 순서에 없는 건 뒤로
    prompts.sort((a, b) => {
        const ia = order.indexOf(a.identifier);
        const ib = order.indexOf(b.identifier);
        return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib);
    });

    if (!prompts.length) {
        $list.html('<div class="pw-hint">프롬프트가 없어요.</div>');
        return;
    }

    $list.html(prompts.map(p => {
        const on = enabled.get(p.identifier) === true;
        const empty = !p.content || !String(p.content).trim();
        return `
        <label class="checkbox_label pw-item${empty ? ' pw-empty' : ''}">
            <input type="checkbox" class="pw-check" data-id="${escapeHtml(p.identifier)}" data-on="${on}">
            <span class="pw-dot ${on ? 'on' : ''}"></span>
            <span class="pw-name">${escapeHtml(p.name || p.identifier)}</span>
            ${empty ? '<span class="pw-tag">비어있음</span>' : ''}
        </label>`;
    }).join(''));
}

function downloadBackup(m) {
    const data = { prompts: m.serviceSettings.prompts, prompt_order: m.serviceSettings.prompt_order };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    a.href = url;
    a.download = `prompt-backup-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function clearSelected() {
    const m = getManager();
    if (!m) return;

    const ids = new Set($('#pw_list .pw-check:checked').map((_, el) => $(el).data('id')).get().map(String));
    const targets = m.serviceSettings.prompts.filter(p => ids.has(p.identifier) && !p.marker);

    if (!targets.length) {
        toastr.info('체크한 항목이 없어요.');
        return;
    }

    const names = targets.slice(0, 10).map(p => `• ${escapeHtml(p.name || p.identifier)}`).join('<br>');
    const more = targets.length > 10 ? `<br>…외 ${targets.length - 10}개` : '';
    const ok = await callGenericPopup(
        `<b>${targets.length}개 토글의 내용을 비울까요?</b><br><small>토글은 그대로 남아요.</small><br><br><small>${names}${more}</small>`,
        POPUP_TYPE.CONFIRM,
    );
    if (!ok) return;

    if ($('#pw_backup').prop('checked')) downloadBackup(m);

    targets.forEach(p => { p.content = ''; });

    m.render();
    await m.saveServiceSettings();
    renderList();
    toastr.success(`${targets.length}개 내용 비움`);
}

jQuery(() => {
    $('#extensions_settings2').append(html);

    $('#pw_refresh').on('click', renderList);
    $('#pw_all').on('click', () => $('#pw_list .pw-check').prop('checked', true));
    $('#pw_none').on('click', () => $('#pw_list .pw-check').prop('checked', false));
    $('#pw_enabled').on('click', () => {
        $('#pw_list .pw-check').each((_, el) => $(el).prop('checked', String($(el).data('on')) === 'true'));
    });
    $('#pw_clear').on('click', clearSelected);

    // 패널 열 때마다 최신 목록으로
    $('#prompt_wipe_settings .inline-drawer-toggle').on('click', () => setTimeout(renderList, 0));
    renderList();
});
