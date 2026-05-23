const AUTH_USERS_KEY = 'todo-users';
const AUTH_SESSION_KEY = 'todo-session';

function hashPassword(password) {
  let hash = 5381;
  for (let i = 0; i < password.length; i++) {
    hash = ((hash << 5) + hash) ^ password.charCodeAt(i);
    hash = hash >>> 0;
  }
  return hash.toString(16);
}

function getUsers() {
  try {
    return JSON.parse(localStorage.getItem(AUTH_USERS_KEY)) || [];
  } catch {
    return [];
  }
}

function saveUsers(users) {
  localStorage.setItem(AUTH_USERS_KEY, JSON.stringify(users));
}

function getCurrentUser() {
  try {
    return JSON.parse(localStorage.getItem(AUTH_SESSION_KEY)) || null;
  } catch {
    return null;
  }
}

function register(email, password) {
  const trimmedEmail = email.trim().toLowerCase();
  const users = getUsers();

  if (users.find(u => u.email === trimmedEmail)) {
    return { success: false, error: '이미 사용 중인 이메일입니다.' };
  }

  users.push({
    email: trimmedEmail,
    passwordHash: hashPassword(password),
    createdAt: Date.now(),
  });
  saveUsers(users);
  return { success: true };
}

function login(email, password) {
  const trimmedEmail = email.trim().toLowerCase();
  const users = getUsers();
  const user = users.find(
    u => u.email === trimmedEmail && u.passwordHash === hashPassword(password)
  );

  if (!user) {
    return { success: false, error: '이메일 또는 패스워드가 올바르지 않습니다.' };
  }

  localStorage.setItem(
    AUTH_SESSION_KEY,
    JSON.stringify({ email: trimmedEmail, loggedInAt: Date.now() })
  );
  return { success: true, email: trimmedEmail };
}

function logout() {
  localStorage.removeItem(AUTH_SESSION_KEY);
}

function validateEmail(email) {
  return email.includes('@') && email.includes('.');
}

function validatePassword(password) {
  return password.length >= 6;
}
