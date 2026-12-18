// /ws: hand the WebSocket to the party server's lobby.
export const onRequest = ({ request, env }) => env.LOBBY.get(env.LOBBY.idFromName('main')).fetch(request);
