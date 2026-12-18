// Инициализация Firebase
const firebaseConfig = {
    databaseURL: "https://neex777-default-rtdb.firebaseio.com/"
};
firebase.initializeApp(firebaseConfig);
const db = firebase.database();

let authMode = 'login';
let currentUser = null;
let selectedUser = null;
let chatListener = null;

// Проверка сохраненной сессии при загрузке
window.onload = () => {
    const savedUser = localStorage.getItem('neex_user');
    if (savedUser) {
        db.ref('users/' + savedUser).once('value').then(snapshot => {
            if (snapshot.exists()) {
                loginSuccess(savedUser, snapshot.val());
            } else {
                localStorage.removeItem('neex_user');
            }
        });
    }
};

// Переключение вкладок Вход / Регистрация
function switchTab(mode) {
    authMode = mode;
    document.getElementById('auth-error').innerText = '';
    document.getElementById('tab-login').classList.toggle('active', mode === 'login');
    document.getElementById('tab-register').classList.toggle('active', mode === 'register');
    document.getElementById('auth-submit').innerText = mode === 'login' ? 'Войти' : 'Зарегистрироваться';
}

// Обработка входа или регистрации
function handleAuth() {
    const username = document.getElementById('auth-username').value.trim().toLowerCase();
    const password = document.getElementById('auth-password').value.trim();
    const errorEl = document.getElementById('auth-error');

    if (!username || !password) {
        errorEl.innerText = 'Заполните все поля';
        return;
    }

    if (/[.#$\[\]]/.test(username)) {
        errorEl.innerText = 'Логин не должен содержать спецсимволы (. # $ [ ])';
        return;
    }

    const userRef = db.ref('users/' + username);

    userRef.once('value').then(snapshot => {
        if (authMode === 'register') {
            if (snapshot.exists()) {
                errorEl.innerText = 'Этот логин уже занят';
            } else {
                const newUserData = {
                    password: password,
                    gems: 100 // Стартовый баланс гемов
                };
                userRef.set(newUserData).then(() => {
                    loginSuccess(username, newUserData);
                });
            }
        } else {
            if (!snapshot.exists()) {
                errorEl.innerText = 'Пользователь не найден';
            } else {
                const userData = snapshot.val();
                if (userData.password === password) {
                    loginSuccess(username, userData);
                } else {
                    errorEl.innerText = 'Неверный пароль';
                }
            }
        }
    });
}

// Успешный вход
function loginSuccess(username, userData) {
    currentUser = username;
    localStorage.setItem('neex_user', username);

    document.getElementById('auth-screen').classList.add('hidden');
    document.getElementById('app-screen').classList.remove('hidden');
    document.getElementById('current-user-name').innerText = username;

    // Следим за балансом гемов в реальном времени
    db.ref('users/' + currentUser + '/gems').on('value', snap => {
        document.getElementById('user-gems').innerText = snap.val() || 0;
    });

    loadUsers();
}

// Выход из аккаунта
function logout() {
    localStorage.removeItem('neex_user');
    location.reload();
}

// Загрузка списка всех пользователей
function loadUsers() {
    db.ref('users').on('value', snapshot => {
        const usersList = document.getElementById('users-list');
        usersList.innerHTML = '';
        const users = snapshot.val();

        for (let user in users) {
            if (user !== currentUser) {
                const div = document.createElement('div');
                div.className = 'user-item' + (selectedUser === user ? ' active' : '');
                div.innerHTML = `
                    <div class="avatar">${user[0]}</div>
                    <span>${user}</span>
                `;
                div.onclick = () => openChat(user);
                usersList.appendChild(div);
            }
        }
    });
}

// Поиск пользователей
function filterUsers() {
    const query = document.getElementById('search-user').value.toLowerCase();
    const items = document.querySelectorAll('.user-item');
    items.forEach(item => {
        const name = item.innerText.toLowerCase();
        item.style.display = name.includes(query) ? 'flex' : 'none';
    });
}

// Открытие чата с выбранным пользователем
function openChat(targetUser) {
    selectedUser = targetUser;
    document.getElementById('no-chat').classList.add('hidden');
    document.getElementById('active-chat').classList.remove('hidden');
    document.getElementById('chat-with-name').innerText = targetUser;

    // Обновляем активный класс в списке
    loadUsers();

    // Уникальный ID комнаты (сортируем имена по алфавиту, чтобы у обоих был один чат)
    const chatId = [currentUser, selectedUser].sort().join('_');

    if (chatListener) {
        chatListener.off();
    }

    const messagesBox = document.getElementById('messages-box');
    chatListener = db.ref('chats/' + chatId);

    chatListener.on('value', snapshot => {
        messagesBox.innerHTML = '';
        const msgs = snapshot.val();
        for (let id in msgs) {
            const msg = msgs[id];
            const div = document.createElement('div');
            const isSent = msg.sender === currentUser;
            div.className = 'message ' + (isSent ? 'sent' : 'received') + (msg.isGift ? ' gift-msg' : '');
            div.innerHTML = `
                <div>${msg.text}</div>
                <span class="msg-time">${msg.time || ''}</span>
            `;
            messagesBox.appendChild(div);
        }
        messagesBox.scrollTop = messagesBox.scrollHeight;
    });
}

// Отправка текстового сообщения
function sendMessage() {
    const input = document.getElementById('message-input');
    const text = input.value.trim();
    if (!text || !selectedUser) return;

    const chatId = [currentUser, selectedUser].sort().join('_');
    const now = new Date();
    const time = now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0');

    db.ref('chats/' + chatId).push({
        sender: currentUser,
        text: text,
        time: time
    });

    input.value = '';
}

function handleEnter(e) {
    if (e.key === 'Enter') sendMessage();
}

// Управление окном подарков
function toggleGiftModal() {
    document.getElementById('gift-modal').classList.toggle('hidden');
}

// Отправка подарка за гемы
function sendGift(giftName, cost) {
    if (!selectedUser) return;

    db.ref('users/' + currentUser + '/gems').once('value').then(snap => {
        const currentGems = snap.val() || 0;
        if (currentGems < cost) {
            alert('Недостаточно гемов! 💎');
            return;
        }

        // Списываем гемы у отправителя и начисляем получателю
        db.ref('users/' + currentUser + '/gems').set(currentGems - cost);
        db.ref('users/' + selectedUser + '/gems').transaction(gems => (gems || 0) + cost);

        // Отправляем сообщение о подарке в чат
        const chatId = [currentUser, selectedUser].sort().join('_');
        const now = new Date();
        const time = now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0');

        db.ref('chats/' + chatId).push({
            sender: currentUser,
            text: `🎁 Отправлен подарок: ${giftName} (💎 ${cost})`,
            time: time,
            isGift: true
        });

        toggleGiftModal();
    });
}
