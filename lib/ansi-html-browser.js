/**
 * ansi-html 浏览器兼容版本
 * 来源: https://github.com/Tjatse/ansi-html
 */
(function() {
  'use strict';
  
  // Reference to https://github.com/sindresorhus/ansi-regex
  var _regANSI = /(?:(?:\u001b\[)|\u009b)(?:(?:[0-9]{1,3})?(?:(?:;[0-9]{0,3})*)?[A-M|f-m])|\u001b[A-M]/;

  var _defColors = {
    reset: ['fff', '000'],
    black: '000',
    red: 'ff0000',
    green: '209805',
    yellow: 'e8bf03',
    blue: '0000ff',
    magenta: 'ff00ff',
    cyan: '00ffee',
    lightgrey: 'f0f0f0',
    darkgrey: '888'
  };
  var _styles = {
    30: 'black', 31: 'red', 32: 'green', 33: 'yellow',
    34: 'blue', 35: 'magenta', 36: 'cyan', 37: 'lightgrey'
  };
  var _openTags = {
    '1': 'font-weight:bold',
    '2': 'opacity:0.5',
    '3': '<i>',
    '4': '<u>',
    '8': 'display:none',
    '9': '<del>'
  };
  var _closeTags = {
    '23': '</i>', '24': '</u>', '29': '</del>'
  };

  [0, 21, 22, 27, 28, 39, 49].forEach(function(n) {
    _closeTags[n] = '</span>';
  });

  function ansiHTML(text) {
    if (!_regANSI.test(text)) {
      return text;
    }

    var ansiCodes = [];
    var ret = text.replace(/\033\[(\d+)m/g, function(match, seq) {
      var ot = _openTags[seq];
      if (ot) {
        if (!!~ansiCodes.indexOf(seq)) {
          ansiCodes.pop();
          return '</span>';
        }
        ansiCodes.push(seq);
        return ot[0] === '<' ? ot : '<span style="' + ot + ';">';
      }

      var ct = _closeTags[seq];
      if (ct) {
        ansiCodes.pop();
        return ct;
      }
      return '';
    });

    var l = ansiCodes.length;
    (l > 0) && (ret += Array(l + 1).join('</span>'));

    return ret;
  }

  ansiHTML.setColors = function(colors) {
    if (typeof colors !== 'object') {
      throw new Error('`colors` parameter must be an Object.');
    }
    var _finalColors = {};
    for (var key in _defColors) {
      var hex = colors.hasOwnProperty(key) ? colors[key] : null;
      if (!hex) {
        _finalColors[key] = _defColors[key];
        continue;
      }
      if ('reset' === key) {
        if (typeof hex === 'string') hex = [hex];
        if (!Array.isArray(hex) || hex.length === 0) {
          throw new Error('The value of `reset` property must be an Array');
        }
        var defHexColor = _defColors[key];
        if (!hex[0]) hex[0] = defHexColor[0];
        if (hex.length === 1 || !hex[1]) hex = [hex[0], defHexColor[1]];
        hex = hex.slice(0, 2);
      } else if (typeof hex !== 'string') {
        throw new Error('The value of `' + key + '` must be a hex string');
      }
      _finalColors[key] = hex;
    }
    _setTags(_finalColors);
  };

  ansiHTML.reset = function() {
    _setTags(_defColors);
  };

  ansiHTML.tags = {};
  Object.defineProperty(ansiHTML.tags, 'open', {
    get: function() { return _openTags; }
  });
  Object.defineProperty(ansiHTML.tags, 'close', {
    get: function() { return _closeTags; }
  });

  function _setTags(colors) {
    _openTags['0'] = 'font-weight:normal;opacity:1;color:#' + colors.reset[0] + ';background:#' + colors.reset[1];
    _openTags['7'] = 'color:#' + colors.reset[1] + ';background:#' + colors.reset[0];
    _openTags['90'] = 'color:#' + colors.darkgrey;
    for (var code in _styles) {
      var color = _styles[code];
      var oriColor = colors[color] || '000';
      _openTags[code] = 'color:#' + oriColor;
      code = parseInt(code);
      _openTags[(code + 10).toString()] = 'background:#' + oriColor;
    }
  }

  ansiHTML.reset();
  
  // 暴露到全局
  window.ansiHTML = ansiHTML;
})();
