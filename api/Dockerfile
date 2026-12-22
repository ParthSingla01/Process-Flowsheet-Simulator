FROM maven:3.9.9-eclipse-temurin-21 AS build

WORKDIR /workspace
COPY . .

RUN mvn --batch-mode --no-transfer-progress -pl api -am -DskipTests package

FROM eclipse-temurin:21-jre

WORKDIR /app
RUN groupadd --system flowsheet \
    && useradd --system --gid flowsheet --home-dir /app flowsheet

COPY --from=build --chown=flowsheet:flowsheet /workspace/api/target/api-*.jar /app/app.jar

ENV JAVA_TOOL_OPTIONS="-Duser.timezone=UTC"
EXPOSE 8080
USER flowsheet

ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75.0", "-jar", "/app/app.jar"]
