export const IPC = {
  // Config
  CONFIG_GET: 'zconsole:config:get',
  CONFIG_SAVE: 'zconsole:config:save',
  MODEL_TEST: 'zconsole:model:test',

  // Conversations
  CONV_LIST: 'zconsole:conv:list',
  CONV_GET: 'zconsole:conv:get',
  CONV_CREATE: 'zconsole:conv:create',
  CONV_UPDATE_META: 'zconsole:conv:update-meta',
  CONV_DELETE: 'zconsole:conv:delete',
  CONV_EXPORT_MD: 'zconsole:conv:export-md',

  // Attachments & Screenshots
  ATTACH_SAVE_BASE64: 'zconsole:attach:save-base64',
  ATTACH_READ_CLIPBOARD: 'zconsole:attach:read-clipboard',
  ATTACH_CAPTURE_SCREEN: 'zconsole:attach:capture-screen',
  ATTACH_PICK_IMAGES: 'zconsole:attach:pick-images',
  ATTACH_GET_DATA_URL: 'zconsole:attach:get-data-url',

  // Workspace & Files
  FS_PICK_DIRECTORY: 'zconsole:fs:pick-directory',
  FS_LIST_TREE: 'zconsole:fs:list-tree',
  FS_SEARCH_FILES: 'zconsole:fs:search-files',
  FS_READ_PREVIEW: 'zconsole:fs:read-preview',
  FS_REVEAL_FINDER: 'zconsole:fs:reveal-finder',

  // Skills
  SKILLS_SCAN: 'zconsole:skills:scan',
  SKILLS_CREATE: 'zconsole:skills:create',
  SKILLS_UPDATE: 'zconsole:skills:update',

  // Agent
  AGENT_SEND: 'zconsole:agent:send',
  AGENT_ABORT: 'zconsole:agent:abort',
  AGENT_APPROVAL: 'zconsole:agent:approval',
  AGENT_EVENT: 'zconsole:agent:event',

  // App
  APP_INFO: 'zconsole:app:info',
} as const;
