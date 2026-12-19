/*!
 * consoul game SDK — https://github.com/consoul
 *
 * Games run inside a sandboxed iframe and never touch the network directly.
 * This tiny bridge (included with <script src="/sdk/consoul.js">) forwards
 * inputs and state to the console over postMessage.
 *
 * Screen:
 *   Consoul.screen({ onInit, onState, onInput, onPlayerJoin, onPlayerLeave })
 *   Consoul.setState({ shared, perPlayer })
 *   Consoul.gameOver({ winnerName, scores, summary })
 *   Consoul.notice('message')
 *
 * Controller:
 *   Consoul.controller({ onInit, onControl })
 *   Consoul.sendInput({ type: 'button', button: 'roll' })
 */
(function (global) {
  'use strict';

  var CHANNEL = 'consoul';
  var framed = global.parent && global.parent !== global;

  var listeners = {
    init: [],
    state: [],
    input: [],
    join: [],
    leave: [],
    control: [],
  };

  var initialized = false;
  var lastControl = null;

  function send(type, payload) {
    if (!framed) return;
    try {
      global.parent.postMessage({ channel: CHANNEL, type: type, payload: payload }, '*');
    } catch (error) {
      /* ignore cross-origin restrictions */
    }
  }

  function on(list, fn) {
    if (typeof fn === 'function') list.push(fn);
  }

  function emit(list, value) {
    for (var i = 0; i < list.length; i += 1) {
      try {
        list[i](value);
      } catch (error) {
        console.error('[consoul] handler error', error);
      }
    }
  }

  global.addEventListener('message', function (event) {
    var data = event.data;
    if (!data || data.channel !== CHANNEL) return;

    switch (data.type) {
      case 'screen:init':
        initialized = true;
        emit(listeners.init, data.payload);
        break;
      case 'screen:state':
        emit(listeners.state, data.payload);
        break;
      case 'screen:input':
        emit(listeners.input, data.payload);
        break;
      case 'screen:player-joined':
        emit(listeners.join, data.payload);
        break;
      case 'screen:player-left':
        emit(listeners.leave, data.payload);
        break;
      case 'controller:init':
        initialized = true;
        lastControl = data.payload && data.payload.control;
        emit(listeners.init, data.payload);
        break;
      case 'controller:state':
        lastControl = data.payload && data.payload.state;
        emit(listeners.control, lastControl);
        break;
      default:
        break;
    }
  });

  var Consoul = {
    /** Register screen-side handlers. */
    screen: function (handlers) {
      handlers = handlers || {};
      on(listeners.init, handlers.onInit);
      on(listeners.state, handlers.onState);
      on(listeners.input, handlers.onInput);
      on(listeners.join, handlers.onPlayerJoin);
      on(listeners.leave, handlers.onPlayerLeave);
      // Ask the console for the initial payload.
      send('screen:ready', {});
      return Consoul;
    },

    /** Register controller-side handlers. */
    controller: function (handlers) {
      handlers = handlers || {};
      on(listeners.init, handlers.onInit);
      on(listeners.control, handlers.onControl);
      send('controller:ready', {});
      return Consoul;
    },

    /**
     * Publish what the phones should show.
     * shared: state for every player; perPlayer: keyed by player id.
     */
    setState: function (sharedOrObject, perPlayer) {
      var shared = sharedOrObject;
      if (
        sharedOrObject &&
        typeof sharedOrObject === 'object' &&
        ('shared' in sharedOrObject || 'perPlayer' in sharedOrObject) &&
        perPlayer === undefined
      ) {
        perPlayer = sharedOrObject.perPlayer;
        shared = sharedOrObject.shared;
      }
      send('screen:set-state', { shared: shared, perPlayer: perPlayer });
      return Consoul;
    },

    /** End the round and show results on the console + phones. */
    gameOver: function (result) {
      send('screen:game-over', { result: result || {} });
      return Consoul;
    },

    /** Small toast on the console. */
    notice: function (message) {
      send('screen:notice', { message: message });
      return Consoul;
    },

    /** Send an input from a controller. */
    sendInput: function (input) {
      send('controller:input', { input: input });
      return Consoul;
    },

    /** Latest control state received on a controller (may be null). */
    getControl: function () {
      return lastControl;
    },

    /** Short haptic tick where supported. */
    haptic: function (duration) {
      if (global.navigator && typeof global.navigator.vibrate === 'function') {
        global.navigator.vibrate(duration || 10);
      }
    },

    version: '1.0.0',
  };

  global.Consoul = Consoul;
})(window);
