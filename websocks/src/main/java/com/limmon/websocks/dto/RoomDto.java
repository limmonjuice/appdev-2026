package com.limmon.websocks.dto;

import java.util.List;

public class RoomDto {
    private String id;
    private String name;
    private String type; // "ROOM" or "DM"
    private List<String> members;
    private String createdBy;
    private String code;

    public RoomDto() {
    }

    public RoomDto(String id, String name, String type, List<String> members, String createdBy, String code) {
        this.id = id;
        this.name = name;
        this.type = type;
        this.members = members;
        this.createdBy = createdBy;
        this.code = code;
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getType() {
        return type;
    }

    public void setType(String type) {
        this.type = type;
    }

    public List<String> getMembers() {
        return members;
    }

    public void setMembers(List<String> members) {
        this.members = members;
    }

    public String getCreatedBy() {
        return createdBy;
    }

    public void setCreatedBy(String createdBy) {
        this.createdBy = createdBy;
    }

    public String getCode() {
        return code;
    }

    public void setCode(String code) {
        this.code = code;
    }
}
