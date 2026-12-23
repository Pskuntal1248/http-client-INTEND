package com.intend.runtime;

/** Incremental UTF-8 budget, including surrogate pairs split across fragments. */
final class BoundedText {

  private final StringBuilder text = new StringBuilder();
  private int bytes;
  private boolean high;

  void append(CharSequence data) {
    for (int i = 0; i < data.length(); i++) {
      char c = data.charAt(i);
      int add = high && Character.isLowSurrogate(c) ? 1 : c < 128 ? 1 : c < 2048 ? 2 : 3;
      Json.require(bytes + add <= Json.LIMIT, "Message exceeds 2 MB UTF-8 limit");
      bytes += add;
      text.append(c);
      high = Character.isHighSurrogate(c);
    }
  }

  void clear() {
    text.setLength(0);
    bytes = 0;
    high = false;
  }

  public String toString() {
    return text.toString();
  }
}
