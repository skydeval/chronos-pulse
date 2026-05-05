package com.timeserver;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.time.*;
import java.util.*;

@SpringBootApplication
@RestController
public class TimeApplication {

    public static void main(String[] args) {
        SpringApplication.run(TimeApplication.class, args);
    }

    @GetMapping("/api/time")
    public Map<String, Object> getTime(@RequestParam(defaultValue = "America/New_York") String tz) {
        Instant now = Instant.now();
        ZonedDateTime est = now.atZone(ZoneId.of("America/New_York"));

        ZonedDateTime custom;
        try {
            custom = now.atZone(ZoneId.of(tz));
        } catch (DateTimeException e) {
            throw new ResponseStatusException(
                HttpStatus.BAD_REQUEST,
                "Unknown timezone: " + tz + ". Use IANA names like 'America/New_York' or 'UTC'."
            );
        }

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("utc_format", now.toString());
        response.put("unix_timestamp", now.getEpochSecond());
        response.put("default_clock", Map.of("timezone", "EST/EDT", "time", est.toString()));
        response.put("requested_clock", Map.of("timezone", tz, "time", custom.toString()));
        return response;
    }
}
