package com.intend.runtime;

import static org.junit.jupiter.api.Assertions.*;

import com.google.protobuf.*;
import java.util.*;
import org.junit.jupiter.api.*;

class GrpcDocumentationTest {

  @Test
  void selectedMethodReachableInventoryWithoutDefaultLiterals() throws Exception {
    var result = GrpcInspector.document(GrpcInspectorTest.descriptor(), "fixture.Echo/Say");
    assertEquals("fixture.Text", result.path("input").asText());
    assertEquals(1, result.path("messages").size());
    assertEquals("text", result.at("/messages/0/fields/0/jsonName").asText());
    assertFalse(result.toString().contains("defaultValue"));
    assertThrows(Exception.class, () ->
      GrpcInspector.document(GrpcInspectorTest.descriptor(), "missing")
    );
  }

  @Test
  void recursiveMapEnumOneofAndCustomJsonNames() throws Exception {
    var f = DescriptorProtos.FileDescriptorProto.newBuilder()
      .setName("node.proto")
      .setPackage("test")
      .setSyntax("proto2");
    f.addEnumType(
      DescriptorProtos.EnumDescriptorProto.newBuilder()
        .setName("State")
        .addValue(DescriptorProtos.EnumValueDescriptorProto.newBuilder().setName("OK").setNumber(0))
    );
    var node = DescriptorProtos.DescriptorProto.newBuilder()
      .setName("Node")
      .addOneofDecl(DescriptorProtos.OneofDescriptorProto.newBuilder().setName("choice"));
    node.addField(
      field("next", 1, ".test.Node", DescriptorProtos.FieldDescriptorProto.Type.TYPE_MESSAGE)
    );
    node.addField(
      field("state", 2, ".test.State", DescriptorProtos.FieldDescriptorProto.Type.TYPE_ENUM)
    );
    node.addField(
      DescriptorProtos.FieldDescriptorProto.newBuilder()
        .setName("private_field")
        .setJsonName("customName")
        .setNumber(3)
        .setType(DescriptorProtos.FieldDescriptorProto.Type.TYPE_STRING)
        .setLabel(DescriptorProtos.FieldDescriptorProto.Label.LABEL_OPTIONAL)
        .setDefaultValue("PRIVATE_DEFAULT")
    );
    node.addField(
      DescriptorProtos.FieldDescriptorProto.newBuilder()
        .setName("selected")
        .setNumber(4)
        .setType(DescriptorProtos.FieldDescriptorProto.Type.TYPE_STRING)
        .setOneofIndex(0)
    );
    f.addMessageType(node).addService(
      DescriptorProtos.ServiceDescriptorProto.newBuilder()
        .setName("Service")
        .addMethod(
          DescriptorProtos.MethodDescriptorProto.newBuilder()
            .setName("Call")
            .setInputType(".test.Node")
            .setOutputType(".test.Node")
        )
    );
    String data = Base64.getEncoder().encodeToString(
      DescriptorProtos.FileDescriptorSet.newBuilder().addFile(f).build().toByteArray()
    );
    var report = GrpcInspector.document(data, "test.Service/Call");
    assertEquals(1, report.path("messages").size());
    assertEquals("OK", report.at("/enums/0/values/0/name").asText());
    assertEquals("customName", report.at("/messages/0/fields/2/jsonName").asText());
    assertEquals("choice", report.at("/messages/0/fields/3/oneof").asText());
    assertFalse(report.toString().contains("PRIVATE_DEFAULT"));
  }

  static DescriptorProtos.FieldDescriptorProto.Builder field(
    String n,
    int number,
    String type,
    DescriptorProtos.FieldDescriptorProto.Type kind
  ) {
    return DescriptorProtos.FieldDescriptorProto.newBuilder()
      .setName(n)
      .setNumber(number)
      .setTypeName(type)
      .setType(kind);
  }
}
