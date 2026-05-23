// ── Auth UI ──

function switchAuthTab(tab) {
  const isLogin = tab === 'login';
  document.getElementById('login-form').classList.toggle('hidden', !isLogin);
  document.getElementById('signup-form').classList.toggle('hidden', isLogin);
  document.getElementById('tab-login').classList.toggle('active', isLogin);
  document.getElementById('tab-signup').classList.toggle('active', !isLogin);
  document.getElementById('tab-login').setAttribute('aria-selected', isLogin);
  document.getElementById('tab-signup').setAttribute('aria-selected', !isLogin);
  document.getElementById('login-error').textContent = '';
  document.getElementById('signup-error').textContent = '';
}

function showAuthScreen() {
  document.getElementById('auth-screen').classList.remove('hidden');
  document.getElementById('todo-screen').classList.add('hidden');
  setTimeout(() => document.getElementById('login-email').focus(), 50);
}

function showTodoScreen(email) {
  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('todo-screen').classList.remove('hidden');
  document.getElementById('userEmail').textContent = email;
  document.getElementById('userAvatar').textContent = email[0].toUpperCase();
  initTodos(email);
}

function handleLogin(e) {
  e.preventDefault();
  const email = document.getElementById('login-email').value;
  const password = document.getElementById('login-password').value;
  const errorEl = document.getElementById('login-error');

  if (!validateEmail(email)) {
    errorEl.textContent = '올바른 이메일 형식을 입력해주세요.';
    return;
  }

  const result = login(email, password);
  if (result.success) {
    document.getElementById('login-password').value = '';
    showTodoScreen(result.email);
  } else {
    errorEl.textContent = result.error;
  }
}

function handleSignup(e) {
  e.preventDefault();
  const email = document.getElementById('signup-email').value;
  const password = document.getElementById('signup-password').value;
  const confirm = document.getElementById('signup-confirm').value;
  const errorEl = document.getElementById('signup-error');

  if (!validateEmail(email)) {
    errorEl.textContent = '올바른 이메일 형식을 입력해주세요.';
    return;
  }
  if (!validatePassword(password)) {
    errorEl.textContent = '패스워드는 6자 이상이어야 합니다.';
    return;
  }
  if (password !== confirm) {
    errorEl.textContent = '패스워드가 일치하지 않습니다.';
    return;
  }

  const result = register(email, password);
  if (result.success) {
    const loginResult = login(email, password);
    document.getElementById('signup-password').value = '';
    document.getElementById('signup-confirm').value = '';
    showTodoScreen(loginResult.email);
  } else {
    errorEl.textContent = result.error;
  }
}

function handleLogout() {
  logout();
  todos = [];
  currentUserEmail = null;
  showAuthScreen();
  switchAuthTab('login');
}

// ── Todo ──

const STORAGE_PREFIX = 'todo-app-data-';

let todos = [];
let currentFilter = 'all';
let currentUserEmail = null;

function getTodoKey(email) {
  return STORAGE_PREFIX + email;
}

function loadTodos(email) {
  try {
    todos = JSON.parse(localStorage.getItem(getTodoKey(email))) || [];
  } catch {
    todos = [];
  }
}

function saveTodos() {
  localStorage.setItem(getTodoKey(currentUserEmail), JSON.stringify(todos));
}

function initTodos(email) {
  currentUserEmail = email;
  currentFilter = 'all';
  document.querySelectorAll('.tab').forEach(t => {
    t.classList.toggle('active', t.dataset.filter === 'all');
    t.setAttribute('aria-selected', t.dataset.filter === 'all');
  });
  loadTodos(email);
  render();
  document.getElementById('todoInput').focus();
}

function createTodo(text) {
  return {
    id: Date.now().toString(),
    text: text.trim(),
    completed: false,
    createdAt: Date.now(),
  };
}

function addTodo(text) {
  if (!text.trim()) return;
  todos.unshift(createTodo(text));
  saveTodos();
  render();
}

function toggleTodo(id) {
  const todo = todos.find(t => t.id === id);
  if (todo) {
    todo.completed = !todo.completed;
    saveTodos();
    render();
  }
}

function deleteTodo(id) {
  todos = todos.filter(t => t.id !== id);
  saveTodos();
  render();
}

function updateTodo(id, newText) {
  const trimmed = newText.trim();
  if (!trimmed) return;
  const todo = todos.find(t => t.id === id);
  if (todo) {
    todo.text = trimmed;
    saveTodos();
    render();
  }
}

function clearCompleted() {
  todos = todos.filter(t => !t.completed);
  saveTodos();
  render();
}

function getFilteredTodos() {
  if (currentFilter === 'active') return todos.filter(t => !t.completed);
  if (currentFilter === 'completed') return todos.filter(t => t.completed);
  return todos;
}

function startEdit(id, itemEl) {
  const textEl = itemEl.querySelector('.todo-text');
  const actionsEl = itemEl.querySelector('.todo-actions');
  const currentText = textEl.textContent;

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'todo-edit-input';
  input.value = currentText;
  input.maxLength = 200;

  textEl.replaceWith(input);
  actionsEl.style.opacity = '1';

  const editBtn = itemEl.querySelector('.btn-edit');
  editBtn.textContent = '저장';
  editBtn.onclick = () => commitEdit(id, input.value);

  input.focus();
  input.select();

  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') commitEdit(id, input.value);
    if (e.key === 'Escape') render();
  });

  input.addEventListener('blur', () => {
    setTimeout(() => {
      if (document.contains(input)) render();
    }, 150);
  });
}

function commitEdit(id, value) {
  if (value.trim()) {
    updateTodo(id, value);
  } else {
    render();
  }
}

function renderTodoItem(todo) {
  const li = document.createElement('li');
  li.className = `todo-item${todo.completed ? ' completed' : ''}`;
  li.dataset.id = todo.id;

  const checkboxWrap = document.createElement('div');
  checkboxWrap.className = 'todo-checkbox-wrap';

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'todo-checkbox';
  checkbox.checked = todo.completed;
  checkbox.setAttribute('aria-label', todo.text + ' 완료 여부');
  checkbox.addEventListener('change', () => toggleTodo(todo.id));
  checkboxWrap.appendChild(checkbox);

  const textEl = document.createElement('span');
  textEl.className = 'todo-text';
  textEl.textContent = todo.text;
  textEl.title = '클릭하여 수정';
  textEl.addEventListener('click', () => startEdit(todo.id, li));

  const actions = document.createElement('div');
  actions.className = 'todo-actions';

  const editBtn = document.createElement('button');
  editBtn.className = 'btn btn-icon btn-edit';
  editBtn.textContent = '수정';
  editBtn.setAttribute('aria-label', '수정');
  editBtn.addEventListener('click', () => startEdit(todo.id, li));

  const deleteBtn = document.createElement('button');
  deleteBtn.className = 'btn btn-icon btn-delete';
  deleteBtn.textContent = '삭제';
  deleteBtn.setAttribute('aria-label', '삭제');
  deleteBtn.addEventListener('click', () => deleteTodo(todo.id));

  actions.append(editBtn, deleteBtn);
  li.append(checkboxWrap, textEl, actions);
  return li;
}

function render() {
  const listEl = document.getElementById('todoList');
  const itemCountEl = document.getElementById('itemCount');
  const clearBtn = document.getElementById('clearCompleted');
  const filtered = getFilteredTodos();

  listEl.innerHTML = '';

  if (filtered.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'empty-state';
    const icon = document.createElement('span');
    icon.className = 'empty-icon';
    icon.textContent =
      currentFilter === 'completed' ? '✅' :
      currentFilter === 'active' ? '🎉' : '📝';
    const msg = document.createElement('span');
    msg.textContent =
      currentFilter === 'completed' ? '완료된 항목이 없습니다.' :
      currentFilter === 'active' ? '미완료 항목이 없습니다.' :
      '할 일을 추가해보세요!';
    empty.append(icon, msg);
    listEl.appendChild(empty);
  } else {
    filtered.forEach(todo => listEl.appendChild(renderTodoItem(todo)));
  }

  const activeCount = todos.filter(t => !t.completed).length;
  itemCountEl.textContent = `${activeCount}개 남음`;

  const hasCompleted = todos.some(t => t.completed);
  clearBtn.style.display = hasCompleted ? 'inline-block' : 'none';
}

// ── Event listeners ──

document.getElementById('todoForm').addEventListener('submit', e => {
  e.preventDefault();
  const input = document.getElementById('todoInput');
  addTodo(input.value);
  input.value = '';
  input.focus();
});

document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    currentFilter = tab.dataset.filter;
    render();
  });
});

document.getElementById('clearCompleted').addEventListener('click', clearCompleted);

// ── Init ──

function hideSplash(callback) {
  const splash = document.getElementById('splash-screen');
  splash.classList.add('splash-exit');
  splash.addEventListener('animationend', () => {
    splash.classList.add('hidden');
    callback();
  }, { once: true });
}

document.getElementById('splashStartBtn').addEventListener('click', () => {
  hideSplash(() => {
    const user = getCurrentUser();
    if (user) {
      showTodoScreen(user.email);
    } else {
      showAuthScreen();
    }
  });
});

(function init() {
  const user = getCurrentUser();
  if (user) {
    // 이미 로그인된 경우 스플래시를 1초만 보여주고 자동 이동
    setTimeout(() => hideSplash(() => showTodoScreen(user.email)), 1000);
  }
  // 미로그인 상태는 버튼 클릭을 기다림
})();
