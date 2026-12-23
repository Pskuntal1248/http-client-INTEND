package com.intend.runtime;

import java.util.*;
import java.util.regex.*;
import org.w3c.dom.*;

/** Bounded location path interpreter. Never evaluates arbitrary XPath. */
final class XmlPathQuery {

  record Step(boolean descendant, String name, Integer index, String attribute, String value) {}

  static List<Step> parse(String expression) {
    Json.require(expression.startsWith("/"), "XPath must start with /");
    List<Step> steps = new ArrayList<>();
    int at = 0;
    while (at < expression.length()) {
      Json.require(steps.size() < 32 && expression.charAt(at) == '/', "XPath max32 steps");
      boolean desc = at + 1 < expression.length() && expression.charAt(at + 1) == '/';
      at += desc ? 2 : 1;
      int start = at;
      char quote = 0;
      int bracket = 0;
      for (; at < expression.length(); at++) {
        char c = expression.charAt(at);
        if (quote != 0) {
          if (c == quote) quote = 0;
        } else if (c == '\'' || c == '"') quote = c;
        else if (c == '[') bracket++;
        else if (c == ']') bracket--;
        else if (c == '/' && bracket == 0) break;
      }
      Json.require(quote == 0 && bracket == 0, "Unclosed XPath selector");
      String segment = expression.substring(start, at);
      Matcher text = Pattern.compile("(text|comment)\\(\\)(?:\\[([1-9][0-9]{0,5})\\])?").matcher(
        segment
      );
      if (text.matches()) {
        Json.require(
          at == expression.length(),
          "text()/comment() supports terminal selection only"
        );
        steps.add(
          new Step(
            desc,
            text.group(1) + "()",
            text.group(2) == null ? null : Integer.valueOf(text.group(2)),
            null,
            null
          )
        );
        continue;
      }
      Matcher m = Pattern.compile(
        "(@?[A-Za-z_][A-Za-z0-9_.-]*|\\*)(?:\\[([1-9][0-9]{0,5})\\]|\\[@([A-Za-z_][A-Za-z0-9_.-]*)(?:=(['\"])([^'\"<>]{0,100})\\4)?\\])?"
      ).matcher(segment);
      Json.require(
        m.matches(),
        "XPath supports names/*/@attribute,[index] or [@name='literal'];no namespaces/functions/general predicates"
      );
      String name = m.group(1);
      Json.require(
        !name.startsWith("@") || (!desc && m.group(3) == null),
        "Descendant attribute axis/predicate unsupported"
      );
      steps.add(
        new Step(
          desc,
          name,
          m.group(2) == null ? null : Integer.valueOf(m.group(2)),
          m.group(3),
          m.group(5)
        )
      );
    }
    return steps;
  }

  record Visit(Node node, int depth) {}

  static void budget(int[] work) {
    Json.require(++work[0] <= 100000, "XPath exceeds100000 node visits");
  }

  static List<Node> children(Node parent, Step step, int[] work) {
    List<Node> out = new ArrayList<>();
    if (step.name().startsWith("@")) {
      budget(work);
      if (parent.getNodeType() == Node.ELEMENT_NODE) {
        Node attr = parent.getAttributes().getNamedItem(step.name().substring(1));
        if (attr != null && (step.index() == null || step.index() == 1)) out.add(attr);
      }
      return out;
    }
    NodeList list = parent.getChildNodes();
    int position = 0;
    if (step.name().equals("text()") || step.name().equals("comment()")) {
      for (int i = 0; i < list.getLength(); i++) {
        budget(work);
        Node node = list.item(i);
        if (
          node.getNodeType() ==
            (step.name().equals("text()") ? Node.TEXT_NODE : Node.COMMENT_NODE) &&
          (step.index() == null || ++position == step.index())
        ) out.add(node);
      }
      return out;
    }
    for (int i = 0; i < list.getLength(); i++) {
      budget(work);
      Node n = list.item(i);
      if (
        n.getNodeType() != Node.ELEMENT_NODE ||
        (!step.name().equals("*") && !n.getNodeName().equals(step.name()))
      ) continue;
      if (step.attribute() != null) {
        Node a = n.getAttributes().getNamedItem(step.attribute());
        if (a == null || (step.value() != null && !a.getNodeValue().equals(step.value()))) continue;
      }
      if (step.index() == null || ++position == step.index()) out.add(n);
    }
    return out;
  }

  static List<Node> select(Document document, String expression) {
    List<Step> steps = parse(expression);
    int[] work = { 0 };
    Deque<Visit> check = new ArrayDeque<>();
    check.push(new Visit(document, 0));
    while (!check.isEmpty()) {
      Visit v = check.pop();
      budget(work);
      Json.require(v.depth() <= 128, "XML query depth exceeds128");
      if (v.node().getNodeType() == Node.ELEMENT_NODE) {
        Json.require(!v.node().getNodeName().contains(":"), "XML namespaces unsupported");
        NamedNodeMap attrs = v.node().getAttributes();
        for (int i = 0; i < attrs.getLength(); i++) {
          budget(work);
          String n = attrs.item(i).getNodeName();
          Json.require(!n.equals("xmlns") && !n.contains(":"), "XML namespaces unsupported");
        }
      }
      NodeList list = v.node().getChildNodes();
      for (int i = list.getLength() - 1; i >= 0; i--) check.push(
        new Visit(list.item(i), v.depth() + 1)
      );
      Json.require(check.size() <= 100000, "XML query pending bound100000");
    }
    List<Node> current = List.of(document);
    for (Step step : steps) {
      List<Node> next = new ArrayList<>();
      Set<Node> seen = Collections.newSetFromMap(new IdentityHashMap<>());
      for (Node origin : current) {
        Deque<Node> pending = new ArrayDeque<>();
        pending.push(origin);
        while (!pending.isEmpty()) {
          Node parent = pending.pop();
          for (Node match : children(parent, step, work))
            if (seen.add(match)) {
              Json.require(next.size() < 1000, "XPath exceeds1000 matches");
              next.add(match);
            }
          if (step.descendant()) {
            NodeList list = parent.getChildNodes();
            for (int i = list.getLength() - 1; i >= 0; i--) if (
              list.item(i).getNodeType() == Node.ELEMENT_NODE
            ) pending.push(list.item(i));
          }
        }
      }
      next.sort((x, y) ->
        x == y ? 0 : (x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING) != 0 ? -1 : 1
      );
      current = next;
    }
    return current;
  }
}
